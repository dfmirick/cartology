import type { Map as MLMap, MapGeoJSONFeature } from 'maplibre-gl';
import type { Feature, FeatureCollection, GeoJsonProperties } from 'geojson';
import type { LabelCase, Settings } from '../settings';
import type { Rect } from '../poster';
import { fitsStreets, labelKeyOf, POINT_LABEL_LAYERS, POI_TEXT_GAP, RUN_COUNT, STREET_LABEL_LAYER, textMaxWidth, textSizeAt, waterSizeFactor } from '../style/vintage';
import { cssFont, loadFonts } from '../fonts';
import { alongCurve, boxOutline, capRuns, charScales, labelLook, type TextBox } from './style';
import { insideLimits, placeOnly, projectLimits } from '../limits';

type Box = [number, number, number, number];
type Pt = [number, number];
type Break = { index: number; x: number; prior: Break | null; badness: number };

interface Lettering {
  text: string;
  font: string;
  size: number;
  spacing: number;
  case: LabelCase;
  underline: boolean;
  curve: number;
  box: TextBox;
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
const BASELINE_DROP = 10.5 / 24;
const SAG_PER_WIDTH = 0.12;
const UNDERLINE_DROP = 0.5;
const UNDERLINE_WIDTH = 0.06;
const UNDERLINE_STEPS = 16;
const MIN_GAP = 2;
const STREET_SPACING = 250;
const STREET_MAX_BEND = (30 * Math.PI) / 180;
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

const emInk = new Map<string, [number, number]>();

function glyphInk(ch: string, font: string): [number, number] {
  const key = `${font}|${ch}`;
  let ink = emInk.get(key);
  if (ink === undefined) {
    ctx.font = cssFont(font, MEASURE_SIZE);
    const m = ctx.measureText(ch);
    ink = [m.actualBoundingBoxAscent / MEASURE_SIZE, m.actualBoundingBoxDescent / MEASURE_SIZE];
    emInk.set(key, ink);
  }
  return ink;
}

function inkBand(l: Lettering): [number, number] | null {
  let top = Infinity, bottom = -Infinity;
  for (const { ch, scale } of charScales(l.text, l.case)) {
    if (/\s/.test(ch)) continue;
    const size = l.size * scale;
    const [ascent, descent] = glyphInk(ch, l.font);
    top = Math.min(top, (BASELINE_DROP - ascent) * size);
    bottom = Math.max(bottom, (BASELINE_DROP + descent) * size);
  }
  return top < bottom ? [top, bottom] : null;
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
  const highlight = (u0: number, u1: number, v0: number, v1: number, base: (u: number) => { x: number; y: number; slope: number }): Feature[] => {
    if (l.box.shape === 'none') return [];
    const p = l.box.padding;
    const ring = boxOutline(u0 - p, u1 + p, v0 - p, v1 + p, l.box.shape).map(([u, v]) => at(...alongCurve(u, v, base)));
    return [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] }, properties: { _layer: 'box', _of: f.layer.id, _color: l.box.color, _opacity: l.box.opacity } }];
  };
  const underline = (points: [number, number][]): Feature => ({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: points.map(([x, y]) => at(x, y)) },
    properties: { _layer: 'underline', _of: f.layer.id, _w: Math.max(0.6, l.size * UNDERLINE_WIDTH) },
  });

  if (!l.curve) {
    const lineHeight = l.size * LINE_HEIGHT;
    const widest = Math.max(0, ...lines);
    const blockHalf = (lines.length * lineHeight) / 2;
    const tx = cx + offset;
    const firstMid = lineHeight / 2 - blockHalf;
    const [inkTop, inkBottom] = inkBand(l) ?? [-lineHeight / 2, lineHeight / 2];
    const out = [...highlight(-widest / 2, widest / 2, firstMid + inkTop, -firstMid + inkBottom, (u) => ({ x: tx + u, y: cy, slope: 0 })), point(cx, cy, { ...props, ...runFields(l) })];
    if (l.underline) {
      const top = cy - blockHalf;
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
  const lineHalf = (l.size * LINE_HEIGHT) / 2;
  const [inkTop, inkBottom] = inkBand(l) ?? [-lineHalf, lineHalf];
  const out: Feature[] = highlight(-half, half, inkTop, inkBottom, (u) => ({ x: cx + u, y: cy + along(u).y, slope: along(u).slope }));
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
    const lettering: Lettering = { text, font: look.font, size, spacing: look.spacing, case: look.case, underline: look.underline, curve: look.curve, box: look.box };
    const { w, h, lines } = look.curve ? { w: singleLineWidth(lettering), h: size * LINE_HEIGHT, lines: [] } : wrap(lettering, textMaxWidth(labelKey));
    const p = map.project([lng, lat]);
    const halo = Math.max(look.halo.width, look.box.shape === 'none' ? 0 : look.box.padding);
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

function screenPath(points: Pt[]) {
  const d = [0];
  for (let i = 1; i < points.length; i++) d.push(d[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const length = d[d.length - 1];
  const segmentAt = (t: number) => {
    let i = 1;
    while (i < d.length - 1 && d[i] < t) i++;
    return i;
  };
  const angleOf = (i: number) => Math.atan2(points[i][1] - points[i - 1][1], points[i][0] - points[i - 1][0]);
  const at = (t: number) => {
    const i = segmentAt(Math.max(0, Math.min(length, t)));
    const k = (t - d[i - 1]) / (d[i] - d[i - 1]);
    return { x: points[i - 1][0] + (points[i][0] - points[i - 1][0]) * k, y: points[i - 1][1] + (points[i][1] - points[i - 1][1]) * k, angle: angleOf(i) };
  };
  const straightEnough = (from: number, to: number) => {
    for (let i = segmentAt(from) + 1; i <= segmentAt(to); i++) {
      const turn = Math.abs(((angleOf(i) - angleOf(i - 1) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      if (turn > STREET_MAX_BEND) return false;
    }
    return true;
  };
  return { length, at, straightEnough };
}

function streetFeatures(map: MLMap, s: Settings, features: MapGeoJSONFeature[], zoom: number, area: Box, taken: Box[], limits: ReturnType<typeof projectLimits> | null): Feature[] {
  const look = labelLook(s, 'street');
  const searched = s.labels.searchedName.trim().toLowerCase();
  const placedAt = new Map<string, Pt[]>();
  const out: Feature[] = [];
  const lonlat = (x: number, y: number) => {
    const { lng, lat } = map.unproject([x, y]);
    return [lng, lat];
  };
  for (const f of features) {
    const text = String(f.properties['name:en'] ?? f.properties['name:latin'] ?? f.properties.name ?? '');
    if (!text) continue;
    const g = f.geometry;
    const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    const size = textSizeAt(look.size, zoom) * (searched && text.toLowerCase() === searched ? s.labels.searchedScale : 1);
    const l: Lettering = { text, font: look.font, size, spacing: look.spacing, case: look.case, underline: look.underline, curve: 0, box: look.box };
    const letters = glyphs(l);
    const spacing = l.spacing * size;
    const total = sum(letters.map((g) => g.advance)) - spacing;
    const half = total / 2;
    const lineHalf = (size * LINE_HEIGHT) / 2;
    const drop = size * UNDERLINE_DROP;
    const pad = l.box.shape === 'none' ? 0 : l.box.padding;
    const margin = Math.max(look.halo.width, pad);
    for (const line of lines) {
      const points: Pt[] = [];
      for (const [lng, lat] of line) {
        const { x, y } = map.project([lng, lat]);
        const last = points[points.length - 1];
        if (!last || Math.hypot(x - last[0], y - last[1]) > 0.01) points.push([x, y]);
      }
      if (points.length < 2) continue;
      const path = screenPath(points);
      if (path.length < total) continue;
      const centres = [path.length / 2];
      for (let k = 1; path.length / 2 + k * STREET_SPACING + half <= path.length; k++) centres.push(path.length / 2 + k * STREET_SPACING, path.length / 2 - k * STREET_SPACING);
      for (const c of centres) {
        if (!path.straightEnough(c - half, c + half)) continue;
        const mid = path.at(c);
        const flip = Math.cos(mid.angle) < 0;
        const place = (u: number, v: number): Pt => {
          const p = path.at(flip ? c - u : c + u);
          const a = p.angle + (flip ? Math.PI : 0);
          return [p.x - v * Math.sin(a), p.y + v * Math.cos(a)];
        };
        const outline = boxOutline(-half - margin, half + margin, -lineHalf - margin, Math.max(lineHalf, l.underline ? drop : 0) + margin, 'rect').map(([u, v]) => place(u, v));
        const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
        const box: Box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
        if (box[0] < area[0] || box[1] < area[1] || box[2] > area[2] || box[3] > area[3]) continue;
        if (taken.some((other) => overlaps(other, box))) continue;
        const centre = place(0, 0);
        if (placedAt.get(text)?.some(([x, y]) => Math.hypot(x - centre[0], y - centre[1]) < STREET_SPACING / 2)) continue;
        if (limits && ![[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].every(([x, y]) => insideLimits(limits, x, y))) continue;
        taken.push(box);
        placedAt.set(text, [...(placedAt.get(text) ?? []), centre]);
        if (l.box.shape !== 'none') {
          const [inkTop, inkBottom] = inkBand(l) ?? [-lineHalf, lineHalf];
          const ring = boxOutline(-half - pad, half + pad, inkTop - pad, inkBottom + pad, l.box.shape).map(([u, v]) => lonlat(...place(u, v)));
          out.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] }, properties: { _layer: 'box', _of: STREET_LABEL_LAYER, _color: l.box.color, _opacity: l.box.opacity } });
        }
        let x = -half;
        for (const { ch, scale, advance } of letters) {
          const u = x + (advance - spacing) / 2;
          x += advance;
          if (ch === ' ') continue;
          const p = path.at(flip ? c - u : c + u);
          const rot = ((p.angle + (flip ? Math.PI : 0)) * 180) / Math.PI;
          out.push({ type: 'Feature', geometry: { type: 'Point', coordinates: lonlat(p.x, p.y) }, properties: { ...f.properties, _layer: STREET_LABEL_LAYER, _char: ch, _scale: scale, _rot: rot } });
        }
        if (l.underline) {
          const coordinates = Array.from({ length: UNDERLINE_STEPS + 1 }, (_, i) => lonlat(...place(-half + (total * i) / UNDERLINE_STEPS, drop)));
          out.push({ type: 'Feature', geometry: { type: 'LineString', coordinates }, properties: { _layer: 'underline', _of: STREET_LABEL_LAYER, _w: Math.max(0.6, size * UNDERLINE_WIDTH) } });
        }
      }
    }
  }
  return out;
}

export async function fitLabels(map: MLMap, frame: Rect, s: Settings, nudge = true): Promise<FeatureCollection> {
  const features = map.queryRenderedFeatures({ layers: POINT_LABEL_LAYERS.filter((id) => map.getLayer(id)) });
  const zoom = map.getZoom();
  const pad = s.labels.framePadding;
  const inner: Box = [frame.x + pad, frame.y + pad, frame.x + frame.width - pad, frame.y + frame.height - pad];
  const outer: Box = [frame.x, frame.y, frame.x + frame.width, frame.y + frame.height];
  const streets = fitsStreets(s) && map.getLayer(STREET_LABEL_LAYER) ? map.queryRenderedFeatures({ layers: [STREET_LABEL_LAYER] }) : [];
  await loadFonts([...POINT_LABEL_LAYERS, ...(streets.length ? [STREET_LABEL_LAYER] : [])].map((id) => labelLook(s, labelKeyOf(id)).font));
  const labels = measureLabels(map, s, features, zoom, nudge);
  const placed = nudge ? nudgeIntoFrame(labels, inner, outer, s.labels.maxShift) : labels.map((label): [Label, Box] => [label, label.box]);
  const limits = nudge && placeOnly(s) ? projectLimits(s.target.limits, (at) => {
    const q = map.project(at);
    return [q.x, q.y];
  }) : null;
  const streetLetters = streets.length ? streetFeatures(map, s, streets, zoom, nudge ? inner : outer, placed.map(([, box]) => box), limits) : [];
  return { type: 'FeatureCollection', features: [...streetLetters, ...placed.flatMap(([label, box]) => labelFeatures(map, label, box))] };
}
