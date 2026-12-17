import type { Map as MLMap, MapGeoJSONFeature } from 'maplibre-gl';
import type { Feature, FeatureCollection, GeoJsonProperties } from 'geojson';
import type { LabelCase, Settings } from '../settings';
import type { Rect } from '../poster';
import { labelKeyOf, POINT_LABEL_LAYERS, POI_TEXT_GAP, RUN_COUNT, textMaxWidth, textSizeAt, waterSizeFactor } from '../style/vintage';
import { cssFont, loadFonts } from '../fonts';
import { capRuns, charScales, labelLook } from './style';
import { insideLimits, placeOnly, projectLimits } from '../limits';

type Box = [number, number, number, number];
type Break = { index: number; x: number; prior: Break | null; badness: number };

interface Lettering {
  text: string;
  font: string;
  size: number;
  spacing: number;
  case: LabelCase;
  underline: boolean;
  curve: number;
}

interface Label {
  f: MapGeoJSONFeature;
  box: Box;
  priority: number;
  lettering: Lettering;
  lines: number[];
  offset: number;
}

const MEASURE_SIZE = 24;
const LINE_HEIGHT = 1.2;
const SAG_PER_WIDTH = 0.12;
const UNDERLINE_DROP = 0.5;
const UNDERLINE_WIDTH = 0.06;
const UNDERLINE_STEPS = 16;
const MIN_GAP = 2;
const BREAKABLE = new Set([...'\n &)+-/\u00ad\u00b7\u200b\u2010\u2013']);

const ctx = document.createElement('canvas').getContext('2d')!;
const emAdvances = new Map<string, number>();

function glyphAdvance(ch: string, font: string, size: number) {
  const key = `${font}|${ch}`;
  let em = emAdvances.get(key);
  if (em === undefined) {
    ctx.font = cssFont(font, MEASURE_SIZE);
    em = ctx.measureText(ch).width / MEASURE_SIZE;
    emAdvances.set(key, em);
  }
  return em * size;
}

function glyphs(l: Lettering) {
  const spacing = l.spacing * l.size;
  return charScales(l.text, l.case).map(({ ch, scale }) => ({ ch, scale, advance: glyphAdvance(ch, l.font, l.size * scale) + spacing }));
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

const lineWidth = (advances: number[], spacing: number) => Math.max(0, sum(advances) - spacing);

const singleLineWidth = (l: Lettering) => lineWidth(glyphs(l).map((g) => g.advance), l.spacing * l.size);

const sagFor = (width: number, curve: number) => curve * width * SAG_PER_WIDTH;

const overlaps = (a: Box, b: Box) => a[0] < b[2] + MIN_GAP && a[2] > b[0] - MIN_GAP && a[1] < b[3] + MIN_GAP && a[3] > b[1] - MIN_GAP;

const shiftInto = (lo: number, hi: number, min: number, max: number) =>
  hi - lo > max - min ? (min + max) / 2 - (lo + hi) / 2 : lo < min ? min - lo : hi > max ? max - hi : 0;

function wrap(l: Lettering, maxWidth: number) {
  const letters = glyphs(l);
  const chars = letters.map((g) => g.ch);
  const adv = letters.map((g) => g.advance);
  const spacing = l.spacing * l.size;
  const total = sum(adv);
  const target = total / Math.max(1, Math.ceil(total / (maxWidth * l.size)));
  const badness = (w: number, last: boolean) => {
    const r = (w - target) ** 2;
    return last ? (w < target ? r / 2 : r * 2) : r;
  };
  const potential: Break[] = [];
  const evaluate = (index: number, x: number, last: boolean): Break => {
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
  let x = 0;
  chars.forEach((c, i) => {
    if (!/\s/.test(c)) x += adv[i];
    if (i < chars.length - 1 && (BREAKABLE.has(c) || (i < chars.length - 2 && chars[i + 1] === '('))) potential.push(evaluate(i + 1, x, false));
  });
  const breaks: number[] = [];
  for (let b: Break | null = evaluate(chars.length, x, true); b; b = b.prior) breaks.unshift(b.index);
  const lines: number[] = [];
  let start = 0;
  for (const end of breaks) {
    let a = start, b = end;
    while (a < b && /\s/.test(chars[a])) a++;
    while (b > a && /\s/.test(chars[b - 1])) b--;
    lines.push(lineWidth(adv.slice(a, b), spacing));
    start = end;
  }
  return { w: Math.max(0, ...lines), h: breaks.length * l.size * LINE_HEIGHT, lines };
}

function runFields(l: Lettering) {
  const fields: Record<string, string> = {};
  capRuns(l.text, l.case).forEach((run, i) => {
    const key = `_r${Math.min(i, RUN_COUNT - 1)}`;
    fields[key] = (fields[key] ?? '') + run;
  });
  return fields;
}

function labelFeatures(map: MLMap, { f, lettering: l, lines, offset }: Label, box: Box): Feature[] {
  const cx = (box[0] + box[2]) / 2 - offset;
  const cy = (box[1] + box[3]) / 2;
  const props = { ...f.properties, _layer: f.layer.id };
  const at = (x: number, y: number) => {
    const { lng, lat } = map.unproject([x, y]);
    return [lng, lat];
  };
  const point = (x: number, y: number, properties: GeoJsonProperties): Feature => ({ type: 'Feature', geometry: { type: 'Point', coordinates: at(x, y) }, properties });
  const underline = (points: [number, number][]): Feature => ({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: points.map(([x, y]) => at(x, y)) },
    properties: { _layer: 'underline', _of: f.layer.id, _w: Math.max(0.6, l.size * UNDERLINE_WIDTH) },
  });

  if (!l.curve) {
    const out = [point(cx, cy, { ...props, ...runFields(l) })];
    if (l.underline) {
      const lineHeight = l.size * LINE_HEIGHT;
      const top = cy - (lines.length * lineHeight) / 2;
      const widest = Math.max(...lines);
      lines.forEach((w, i) => {
        const x0 = cx + offset - (offset !== 0 ? widest : w) / 2;
        const y = top + (i + 0.5) * lineHeight + l.size * UNDERLINE_DROP;
        out.push(underline([[x0, y], [x0 + w, y]]));
      });
    }
    return out;
  }

  const letters = glyphs(l);
  const spacing = l.spacing * l.size;
  const total = sum(letters.map((g) => g.advance)) - spacing;
  const sag = sagFor(total, l.curve);
  const half = total / 2;
  const along = (u: number) => {
    const t = half ? u / half : 0;
    return { y: sag * t * t - sag / 2, slope: half ? (2 * sag * t) / half : 0 };
  };
  const out: Feature[] = [];
  let x = -half;
  for (const { ch, scale, advance } of letters) {
    const u = x + (advance - spacing) / 2;
    x += advance;
    if (ch === ' ') continue;
    const { y, slope } = along(u);
    out.push(point(cx + u, cy + y, { ...props, _char: ch, _scale: scale, _rot: (Math.atan(slope) * 180) / Math.PI }));
  }
  if (l.underline) {
    out.push(underline(Array.from({ length: UNDERLINE_STEPS + 1 }, (_, i) => {
      const u = -half + (total * i) / UNDERLINE_STEPS;
      return [cx + u, cy + along(u).y + l.size * UNDERLINE_DROP] as [number, number];
    })));
  }
  return out;
}

function measureLabels(map: MLMap, s: Settings, features: MapGeoJSONFeature[], zoom: number, nudge: boolean): Label[] {
  const searched = s.labels.searchedName.trim().toLowerCase();
  const limits = nudge && placeOnly(s) ? projectLimits(s.target.limits, (at) => {
    const q = map.project(at);
    return [q.x, q.y];
  }) : null;
  const seen = new Set<string>();
  const labels: Label[] = [];
  for (const f of features) {
    if (f.geometry.type !== 'Point') continue;
    const text = String(f.properties['name:en'] ?? f.properties['name:latin'] ?? f.properties.name ?? '');
    if (!text) continue;
    const [lng, lat] = f.geometry.coordinates;
    const key = `${f.layer.id}|${text}|${lng.toFixed(4)}|${lat.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const isSearched = !!searched && text.toLowerCase() === searched;
    const labelKey = labelKeyOf(f.layer.id);
    const look = labelLook(s, labelKey);
    const size = textSizeAt(look.size, zoom) * (f.layer.id === 'label-water' ? waterSizeFactor(f.properties.class) : 1) * (isSearched ? s.labels.searchedScale : 1);
    const lettering: Lettering = { text, font: look.font, size, spacing: look.spacing, case: look.case, underline: look.underline, curve: look.curve };
    const { w, h, lines } = look.curve ? { w: singleLineWidth(lettering), h: size * LINE_HEIGHT, lines: [] } : wrap(lettering, textMaxWidth(labelKey));
    const p = map.project([lng, lat]);
    const halo = look.halo.width;
    const bend = Math.abs(sagFor(w, look.curve)) / 2;
    const offset = f.layer.id === 'label-poi' && s.labels.poiMarker ? POI_TEXT_GAP * size + w / 2 : 0;
    const cx = p.x + offset;
    const box: Box = [cx - w / 2 - halo, p.y - h / 2 - halo - bend, cx + w / 2 + halo, p.y + h / 2 + halo + bend];
    if (limits) {
      const [x0, y0, x1, y1] = box;
      const probes = [[x0, y0], [x1, y0], [x0, y1], [x1, y1], [cx, p.y]];
      if (isSearched || !probes.every(([x, y]) => insideLimits(limits, x, y))) continue;
    }
    const priority = isSearched ? -1 : POINT_LABEL_LAYERS.indexOf(f.layer.id) * 1000 + Number(f.properties.rank ?? 99);
    labels.push({ f, box, priority, lettering, lines, offset });
  }
  return labels;
}

function nudgeIntoFrame(labels: Label[], inner: Box, outer: Box, maxShift: number) {
  const placed: [Label, Box][] = [];
  const pending: Label[] = [];
  for (const label of labels.sort((a, b) => a.priority - b.priority)) {
    const [x0, y0, x1, y1] = label.box;
    if (x1 <= outer[0] || x0 >= outer[2] || y1 <= outer[1] || y0 >= outer[3]) continue;
    if (x0 >= inner[0] && x1 <= inner[2] && y0 >= inner[1] && y1 <= inner[3]) placed.push([label, label.box]);
    else pending.push(label);
  }
  for (const label of pending) {
    const [x0, y0, x1, y1] = label.box;
    const dx = shiftInto(x0, x1, inner[0], inner[2]);
    const dy = shiftInto(y0, y1, inner[1], inner[3]);
    if (Math.hypot(dx, dy) > maxShift) continue;
    const box: Box = [x0 + dx, y0 + dy, x1 + dx, y1 + dy];
    if (placed.some(([, other]) => overlaps(other, box))) continue;
    placed.push([label, box]);
  }
  return placed;
}

export async function fitLabels(map: MLMap, frame: Rect, s: Settings, nudge = true): Promise<FeatureCollection> {
  const features = map.queryRenderedFeatures({ layers: POINT_LABEL_LAYERS.filter((id) => map.getLayer(id)) });
  const zoom = map.getZoom();
  const pad = s.labels.framePadding;
  const inner: Box = [frame.x + pad, frame.y + pad, frame.x + frame.width - pad, frame.y + frame.height - pad];
  const outer: Box = [frame.x, frame.y, frame.x + frame.width, frame.y + frame.height];
  await loadFonts(POINT_LABEL_LAYERS.map((id) => labelLook(s, labelKeyOf(id)).font));
  const labels = measureLabels(map, s, features, zoom, nudge);
  const placed = nudge ? nudgeIntoFrame(labels, inner, outer, s.labels.maxShift) : labels.map((label): [Label, Box] => [label, label.box]);
  return { type: 'FeatureCollection', features: placed.flatMap(([label, box]) => labelFeatures(map, label, box)) };
}
