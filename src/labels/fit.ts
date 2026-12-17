import type { Map as MLMap, MapGeoJSONFeature } from 'maplibre-gl';
import type { Feature, FeatureCollection } from 'geojson';
import type { Settings } from '../settings';
import type { Rect } from '../poster';
import { POINT_LABEL_LAYERS, POI_TEXT_GAP, RUN_COUNT, textSizeAt } from '../style/vintage';
import { cssFont, loadFonts } from '../fonts';
import { capRuns, charScales, labelLook, type LabelKey } from './style';
import { insideLimits, placeOnly, projectLimits } from '../limits';
import type { LabelCase } from '../settings';

// Turns MapLibre's placed point labels into the GeoJSON drawn by the "-fit" copy
// layers: labels poking out of the frame are nudged in (or dropped past maxShift),
// and curved labels become one point per letter along a parabola (text on GeoJSON
// lines would be duplicated at every tile boundary).

type Box = [number, number, number, number];

const ctx = document.createElement('canvas').getContext('2d')!;
const advances = new Map<string, number>();

// MapLibre lays text out glyph by glyph (no kerning); reproduce its advances exactly.
function advance(ch: string, font: string, size: number) {
  const key = `${font}|${ch}`;
  let a = advances.get(key);
  if (a === undefined) {
    ctx.font = cssFont(font, 24);
    a = ctx.measureText(ch).width / 24;
    advances.set(key, a);
  }
  return a * size;
}

// Small caps letters are set smaller (labels/style.ts charScales); MapLibre spaces letters by the full size.
function measure(text: string, font: string, size: number, letterSpacingEm: number, c: LabelCase) {
  const sp = letterSpacingEm * size;
  let w = 0;
  for (const { ch, scale } of charScales(text, c)) w += advance(ch, font, size * scale) + sp;
  return Math.max(0, w - sp);
}

const BREAKABLE = new Set([0x0a, 0x20, 0x26, 0x29, 0x2b, 0x2d, 0x2f, 0xad, 0xb7, 0x200b, 0x2010, 0x2013]);
type Break = { index: number; x: number; prior: Break | null; badness: number };

/** Port of MapLibre's balanced line breaking (TaggedString.determineLineBreaks), measuring the widest line. */
function labelBox(text: string, font: string, size: number, ls: number, maxWidthEm: number, cs: LabelCase) {
  const scaled = charScales(text, cs);
  const chars = scaled.map((x) => x.ch);
  const sp = ls * size;
  const adv = scaled.map((x) => advance(x.ch, font, size * x.scale) + sp);
  const total = adv.reduce((a, b) => a + b, 0);
  const lineCount = Math.max(1, Math.ceil(total / (maxWidthEm * size)));
  const target = total / lineCount;
  const badness = (w: number, last: boolean) => {
    const r = (w - target) ** 2;
    return last ? (w < target ? r / 2 : r * 2) : r;
  };
  const evaluate = (index: number, x: number, potential: Break[], last: boolean): Break => {
    let prior: Break | null = null;
    let best = badness(x, last);
    for (const b of potential) {
      const bad = badness(x - b.x, last) + b.badness;
      if (bad <= best) {
        prior = b;
        best = bad;
      }
    }
    return { index, x, prior, badness: best };
  };
  const potential: Break[] = [];
  let x = 0;
  chars.forEach((c, i) => {
    if (!/\s/.test(c)) x += adv[i];
    if (i < chars.length - 1 && (BREAKABLE.has(c.codePointAt(0)!) || (i < chars.length - 2 && chars[i + 1] === '('))) {
      potential.push(evaluate(i + 1, x, potential, false));
    }
  });
  const breaks: number[] = [];
  for (let b: Break | null = evaluate(chars.length, x, potential, true); b; b = b.prior) breaks.unshift(b.index);
  let start = 0;
  const lines: number[] = [];
  for (const end of breaks) {
    let a = start, b = end;
    while (a < b && /\s/.test(chars[a])) a++;
    while (b > a && /\s/.test(chars[b - 1])) b--;
    lines.push(Math.max(0, adv.slice(a, b).reduce((x, y) => x + y, 0) - sp));
    start = end;
  }
  return { w: Math.max(0, ...lines), h: breaks.length * size * 1.2, lines };
}

const KEYS: Record<string, LabelKey> = {
  'label-capital': 'capital',
  'label-city': 'city',
  'label-town': 'town',
  'label-village': 'village',
  'label-suburb': 'suburb',
  'label-poi': 'poi',
  'label-peak': 'peak',
  'label-island': 'island',
  'label-water': 'water',
};
const MAX_WIDTH: Partial<Record<LabelKey, number>> = { poi: 8, peak: 8, water: 8 };

function classFor(s: Settings, layerId: string): { maxWidth: number } & ReturnType<typeof labelLook> {
  const k = KEYS[layerId] ?? 'water';
  return { maxWidth: MAX_WIDTH[k] ?? 10, ...labelLook(s, k) };
}

function waterSizeFactor(f: MapGeoJSONFeature) {
  const c = f.properties.class;
  return c === 'ocean' || c === 'sea' ? 1.4 : c === 'bay' || c === 'strait' ? 1.15 : 1;
}

const curveFor = (s: Settings, layerId: string) => classFor(s, layerId).curve;

// How far a curve bends a label of width w (positive bows upward ∩).
const sagFor = (w: number, curve: number) => curve * w * 0.12;

/** One Point at (cx, cy) for straight text, or one rotated Point per letter along a parabola. */
// Where an underline sits below a line's centre, and how thick it is, as fractions of the text size.
const UNDERLINE_DROP = 0.5;
const UNDERLINE_WIDTH = 0.06;

interface Lettering {
  text: string; // as written; cased here
  font: string;
  size: number;
  ls: number;
  case: LabelCase;
  underline: boolean;
  lines: number[]; // straight labels: each line's width
  left: boolean; // POI text starts at its dot rather than centring on it
}

/** One Point at (cx, cy) for straight text, or one rotated Point per letter along a parabola; plus underlines. ax: from cx to the text's centre. */
function labelFeatures(map: MLMap, cx: number, cy: number, ax: number, l: Lettering, curve: number, props: Record<string, unknown>): Feature[] {
  const toLngLat = (x: number, y: number) => {
    const c = map.unproject([x, y]);
    return [c.lng, c.lat];
  };
  const out: Feature[] = [];
  const rule = (points: [number, number][]) =>
    out.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: points.map(([x, y]) => toLngLat(x, y)) },
      properties: { _layer: 'underline', _of: props._layer, _w: Math.max(0.6, l.size * UNDERLINE_WIDTH) },
    });

  if (!curve) {
    const runs = capRuns(l.text, l.case);
    const fields: Record<string, string> = {};
    // Runs past the last field (words past the sixth) join it.
    runs.forEach((r, i) => {
      const k = `_r${Math.min(i, RUN_COUNT - 1)}`;
      fields[k] = (fields[k] ?? '') + r;
    });
    out.push({ type: 'Feature', geometry: { type: 'Point', coordinates: toLngLat(cx, cy) }, properties: { ...props, ...fields } });
    if (l.underline) {
      const lh = l.size * 1.2;
      const top = cy - (l.lines.length * lh) / 2;
      const widest = Math.max(...l.lines);
      l.lines.forEach((w, i) => {
        const x0 = cx + ax - (l.left ? widest : w) / 2;
        const y = top + (i + 0.5) * lh + l.size * UNDERLINE_DROP;
        rule([[x0, y], [x0 + w, y]]);
      });
    }
    return out;
  }

  const letters = charScales(l.text, l.case);
  const adv = letters.map(({ ch, scale }) => advance(ch, l.font, l.size * scale) + l.ls * l.size);
  const total = adv.reduce((a, b) => a + b, 0) - l.ls * l.size;
  const sag = sagFor(total, curve);
  const half = total / 2;
  const along = (u: number) => {
    const t = half ? u / half : 0;
    return { y: sag * t * t - sag / 2, slope: half ? (2 * sag * t) / half : 0 };
  };
  let x = -half;
  letters.forEach(({ ch, scale }, i) => {
    const u = x + (adv[i] - l.ls * l.size) / 2;
    x += adv[i];
    if (ch === ' ') return;
    const { y, slope } = along(u);
    out.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: toLngLat(cx + u, cy + y) },
      properties: { ...props, _char: ch, _scale: scale, _rot: (Math.atan(slope) * 180) / Math.PI },
    });
  });
  if (l.underline) {
    const steps = 16;
    rule(Array.from({ length: steps + 1 }, (_, i) => {
      const u = -half + (total * i) / steps;
      return [cx + u, cy + along(u).y + l.size * UNDERLINE_DROP] as [number, number];
    }));
  }
  return out;
}

const overlaps = (a: Box, b: Box, m = 2) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m;

/** With nudge false (Styled mode) labels stay where MapLibre put them: copies only, no fitting. */
export async function fitLabels(map: MLMap, frame: Rect, s: Settings, nudge = true): Promise<FeatureCollection> {
  const layers = POINT_LABEL_LAYERS.filter((id) => map.getLayer(id));
  const raw = map.queryRenderedFeatures({ layers });
  const zoom = map.getZoom();
  const pad = s.labels.framePadding;
  const inner: Box = [frame.x + pad, frame.y + pad, frame.x + frame.width - pad, frame.y + frame.height - pad];
  const outer: Box = [frame.x, frame.y, frame.x + frame.width, frame.y + frame.height];

  await loadFonts(POINT_LABEL_LAYERS.map((id) => classFor(s, id).font));
  const seen = new Set<string>();
  // ax: offset from the anchor to the label box centre (POI text sits right of its dot).
  const items: { f: MapGeoJSONFeature; box: Box; priority: number; l: Lettering; ax: number }[] = [];
  const searched = s.labels.searchedName.trim().toLowerCase();
  // Place only, in Preview and the export: only labels wholly inside the limits, as nothing past them is drawn.
  const limits = nudge && placeOnly(s) ? projectLimits(s.target.limits, (at) => {
    const q = map.project(at);
    return [q.x, q.y];
  }) : null;
  for (const f of raw) {
    if (f.geometry.type !== 'Point') continue;
    const text = String(f.properties['name:en'] ?? f.properties['name:latin'] ?? f.properties.name ?? '');
    if (!text) continue;
    // A label can be reported once per tile it touches; same-named places elsewhere are kept.
    const [lng, lat] = f.geometry.coordinates;
    const key = `${f.layer.id}|${text}|${lng.toFixed(4)}|${lat.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const look = classFor(s, f.layer.id);
    const { font, spacing, maxWidth } = look;
    const isSearched = !!searched && text.toLowerCase() === searched;
    const size = textSizeAt(look.size, zoom) * (f.layer.id === 'label-water' ? waterSizeFactor(f) : 1) * (isSearched ? s.labels.searchedScale : 1);
    const curve = curveFor(s, f.layer.id);
    // Curved labels are set on one line; straight ones may wrap.
    const { w, h, lines } = curve ? { w: measure(text, font, size, spacing, look.case), h: size * 1.2, lines: [] } : labelBox(text, font, size, spacing, maxWidth, look.case);
    const p = map.project([lng, lat]);
    const halo = look.halo.width;
    const bend = Math.abs(sagFor(w, curve)) / 2;
    const ax = f.layer.id === 'label-poi' && s.labels.poiMarker ? POI_TEXT_GAP * size + w / 2 : 0;
    const cx = p.x + ax;
    const box: Box = [cx - w / 2 - halo, p.y - h / 2 - halo - bend, cx + w / 2 + halo, p.y + h / 2 + halo + bend];
    if (limits) {
      if (isSearched) continue; // the title carries its name
      const [x0, y0, x1, y1] = box;
      const probes = [[x0, y0], [x1, y0], [x0, y1], [x1, y1], [cx, p.y]];
      if (!probes.every(([x, y]) => insideLimits(limits, x, y))) continue;
    }
    const rank = Number(f.properties.rank ?? 99);
    const priority = isSearched ? -1 : POINT_LABEL_LAYERS.indexOf(f.layer.id) * 1000 + rank;
    const l: Lettering = { text, font, size, ls: spacing, case: look.case, underline: look.underline, lines, left: ax !== 0 };
    items.push({ f, box, priority, l, ax });
  }

  const accepted: Box[] = [];
  const out: Feature[] = [];
  const emit = (it: (typeof items)[number], box: Box) => {
    accepted.push(box);
    const props = { ...it.f.properties, _layer: it.f.layer.id };
    out.push(...labelFeatures(map, (box[0] + box[2]) / 2 - it.ax, (box[1] + box[3]) / 2, it.ax, it.l, curveFor(s, it.f.layer.id), props));
  };

  if (!nudge) {
    for (const it of items) emit(it, it.box);
    return { type: 'FeatureCollection', features: out };
  }

  // Labels inside keep their place; partly-outside ones are nudged in, most important first, unless they collide.
  const pending: typeof items = [];
  for (const it of items.sort((a, b) => a.priority - b.priority)) {
    const [x0, y0, x1, y1] = it.box;
    if (x1 <= outer[0] || x0 >= outer[2] || y1 <= outer[1] || y0 >= outer[3]) continue; // fully outside
    if (x0 >= inner[0] && x1 <= inner[2] && y0 >= inner[1] && y1 <= inner[3]) emit(it, it.box);
    else pending.push(it);
  }
  for (const it of pending) {
    const [x0, y0, x1, y1] = it.box;
    const shift = (lo: number, hi: number, min: number, max: number) =>
      hi - lo > max - min ? (min + max) / 2 - (lo + hi) / 2 : lo < min ? min - lo : hi > max ? max - hi : 0;
    const dx = shift(x0, x1, inner[0], inner[2]);
    const dy = shift(y0, y1, inner[1], inner[3]);
    if (Math.hypot(dx, dy) > s.labels.maxShift) continue;
    const box: Box = [x0 + dx, y0 + dy, x1 + dx, y1 + dy];
    if (accepted.some((a) => overlaps(a, box))) continue;
    emit(it, box);
  }
  return { type: 'FeatureCollection', features: out };
}
