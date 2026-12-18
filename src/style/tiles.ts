import * as maplibregl from 'maplibre-gl';
import { VectorTile, type VectorTileLayer } from '@mapbox/vector-tile';
import Pbf from 'pbf';

export type MergedKind = 'buildings' | 'roads' | 'aeroway' | 'boundary' | 'streets' | 'detail';
type Pt = [number, number];
type Value = string | number | boolean;
type Feat = { type: 1 | 2 | 3; parts: Pt[][]; props?: Record<string, Value> };
type TileLayers = Record<string, Feat[]>;
type Merger = { layers: string[]; merge: (src: Record<string, VectorTileLayer>, toParent: (pts: Pt[]) => Pt[], out: TileLayers) => void; finish?: (out: TileLayers) => void };

export const TILES_URL = 'https://tiles.openfreemap.org/planet';
export const MAX_TILE_ZOOM = 14;
export const NATIVE_BUILDING_ZOOM = 13;

const MAX_MERGE_DEPTH = 4;
const MAPLIBRE_EXTENT = 8192;
const MAX_CONCURRENT_FETCHES = 24;
const DETAIL_LAYERS = ['place', 'poi', 'water_name', 'mountain_peak'];
const JOIN_TOLERANCE = 3;
const MOVE_TO = 1;
const LINE_TO = 2;
const CLOSE_PATH = 7;

export const mergedUrl = (kind: MergedKind, sourceZoom: number) => `${kind}://${sourceZoom}/{z}/{x}/{y}`;
export const minMergedZoom = (sourceZoom: number) => sourceZoom - MAX_MERGE_DEPTH;

let tileUrlTemplate: Promise<string> | null = null;
let activeFetches = 0;
const queuedFetches: (() => void)[] = [];

async function takeFetchSlot(signal: AbortSignal) {
  if (activeFetches >= MAX_CONCURRENT_FETCHES) await new Promise<void>((r) => queuedFetches.push(r));
  activeFetches++;
  if (signal.aborted) {
    releaseFetchSlot();
    throw signal.reason;
  }
}

function releaseFetchSlot() {
  activeFetches--;
  queuedFetches.shift()?.();
}

async function fetchTile(z: number, x: number, y: number, signal: AbortSignal): Promise<VectorTile | null> {
  tileUrlTemplate ??= fetch(TILES_URL).then((r) => r.json()).then((j) => j.tiles[0] as string, (e) => ((tileUrlTemplate = null), Promise.reject(e)));
  const url = (await tileUrlTemplate).replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
  await takeFetchSlot(signal);
  try {
    const res = await fetch(url, { signal });
    return res.ok ? new VectorTile(new Pbf(await res.arrayBuffer())) : null;
  } finally {
    releaseFetchSlot();
  }
}

const samePoint = (a: Pt, b: Pt) => a[0] === b[0] && a[1] === b[1];

const scaled = (points: { x: number; y: number }[], scale: number) => points.map((p): Pt => [p.x * scale, p.y * scale]);

const pick = (props: Record<string, Value>, keys: string[]) =>
  Object.fromEntries(keys.filter((k) => props[k] !== undefined).map((k) => [k, props[k]]));

function clipRing(ring: Pt[], size: number): Pt[] {
  let pts = ring;
  for (const [axis, v, upper] of [[0, 0, false], [0, size, true], [1, 0, false], [1, size, true]] as const) {
    const inside = (p: Pt) => (upper ? p[axis] <= v : p[axis] >= v);
    const out: Pt[] = [];
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      if (inside(a)) out.push(a);
      if (inside(a) !== inside(b)) {
        const t = (v - a[axis]) / (b[axis] - a[axis]);
        out.push(axis === 0 ? [v, a[1] + t * (b[1] - a[1])] : [a[0] + t * (b[0] - a[0]), v]);
      }
    });
    pts = out;
  }
  return pts;
}

function withoutTileEdges(ring: Pt[], size: number): Pt[][] {
  const onEdge = (a: Pt, b: Pt) => (a[0] === b[0] && (a[0] <= 0 || a[0] >= size)) || (a[1] === b[1] && (a[1] <= 0 || a[1] >= size));
  const n = ring.length;
  let start = 0;
  for (let i = 0; i < n; i++) if (onEdge(ring[i], ring[(i + 1) % n])) start = (i + 1) % n;
  const paths: Pt[][] = [];
  let cur: Pt[] = [];
  for (let k = 0; k < n; k++) {
    const a = ring[(start + k) % n], b = ring[(start + k + 1) % n];
    if (onEdge(a, b)) {
      if (cur.length > 1) paths.push(cur);
      cur = [];
    } else {
      if (!cur.length) cur.push(a);
      cur.push(b);
    }
  }
  if (cur.length > 1) paths.push(cur);
  return paths;
}

function clipLine(line: Pt[], size: number): Pt[][] {
  const parts: Pt[][] = [];
  let cur: Pt[] = [];
  for (let i = 0; i < line.length - 1; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    let t0 = 0, t1 = 1, inside = true;
    for (const [p, q] of [[-dx, a[0]], [dx, size - a[0]], [-dy, a[1]], [dy, size - a[1]]]) {
      if (p === 0 ? q < 0 : p < 0 ? q / p > t1 : q / p < t0) inside = false;
      else if (p < 0) t0 = Math.max(t0, q / p);
      else if (p > 0) t1 = Math.min(t1, q / p);
    }
    if (!inside) {
      if (cur.length > 1) parts.push(cur);
      cur = [];
      continue;
    }
    const s: Pt = [a[0] + t0 * dx, a[1] + t0 * dy], e: Pt = [a[0] + t1 * dx, a[1] + t1 * dy];
    const last = cur[cur.length - 1];
    if (!last || !samePoint(last, s)) {
      if (cur.length > 1) parts.push(cur);
      cur = [s];
    }
    cur.push(e);
    if (t1 < 1) {
      parts.push(cur);
      cur = [];
    }
  }
  if (cur.length > 1) parts.push(cur);
  return parts;
}

function ringArea(r: Pt[]) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]);
  return a / 2;
}

const near = (a: Pt, b: Pt) => Math.abs(a[0] - b[0]) <= JOIN_TOLERANCE && Math.abs(a[1] - b[1]) <= JOIN_TOLERANCE;

function joinTwo(a: Pt[], b: Pt[]): Pt[] | null {
  const end = (l: Pt[]) => l[l.length - 1];
  if (near(end(a), b[0])) return [...a, ...b.slice(1)];
  if (near(end(a), end(b))) return [...a, ...[...b].reverse().slice(1)];
  if (near(a[0], end(b))) return [...b, ...a.slice(1)];
  if (near(a[0], b[0])) return [...[...b].reverse(), ...a.slice(1)];
  return null;
}

function joinLines(lines: Pt[][]) {
  const out = [...lines];
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      const joined = joinTwo(out[i], out[j]);
      if (!joined) continue;
      out[i] = joined;
      out.splice(j, 1);
      j = i;
    }
  }
  return out;
}

const outsideTile = (p: { x: number; y: number }, extent: number) => p.x < 0 || p.y < 0 || p.x >= extent || p.y >= extent;

const MERGERS: Record<MergedKind, Merger> = {
  buildings: {
    layers: ['building', 'building_outline'],
    merge(src, toParent, out) {
      const layer = src.building;
      if (!layer) return;
      const scale = MAPLIBRE_EXTENT / layer.extent;
      for (let i = 0; i < layer.length; i++) {
        const rings: Pt[][] = [];
        const paths: Pt[][] = [];
        for (const ring of layer.feature(i).loadGeometry()) {
          const pts = scaled(ring, scale);
          if (pts.length > 1 && samePoint(pts[0], pts[pts.length - 1])) pts.pop();
          const clipped = clipRing(pts, MAPLIBRE_EXTENT);
          if (clipped.length < 3) continue;
          const r = toParent(clipped);
          if (r.length > 2 && samePoint(r[0], r[r.length - 1])) r.pop();
          if (r.length >= 3 && Math.abs(ringArea(r)) >= 0.5) rings.push(r);
          for (const path of withoutTileEdges(clipped, MAPLIBRE_EXTENT)) {
            const pp = toParent(path);
            if (pp.length > 1) paths.push(pp);
          }
        }
        if (rings.length) out.building.push({ type: 3, parts: rings });
        if (paths.length) out.building_outline.push({ type: 2, parts: paths });
      }
    },
  },
  roads: {
    layers: ['transportation'],
    merge(src, toParent, out) {
      const layer = src.transportation;
      if (!layer) return;
      const scale = MAPLIBRE_EXTENT / layer.extent;
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i);
        if (f.type !== 2) continue;
        const parts = f
          .loadGeometry()
          .flatMap((line) => clipLine(scaled(line, scale), MAPLIBRE_EXTENT))
          .map(toParent)
          .filter((p) => p.length > 1);
        if (parts.length) out.transportation.push({ type: 2, parts, props: pick(f.properties, ['class', 'subclass', 'brunnel', 'service', 'ramp']) });
      }
    },
  },
  aeroway: {
    layers: ['aeroway'],
    merge(src, toParent, out) {
      const layer = src.aeroway;
      if (!layer) return;
      const scale = MAPLIBRE_EXTENT / layer.extent;
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i);
        if (f.type !== 2 || f.properties.class !== 'runway') continue;
        const parts = f
          .loadGeometry()
          .flatMap((line) => clipLine(scaled(line, scale), MAPLIBRE_EXTENT))
          .map(toParent)
          .filter((p) => p.length > 1);
        if (parts.length) out.aeroway.push({ type: 2, parts, props: pick(f.properties, ['class']) });
      }
    },
  },
  boundary: {
    layers: ['boundary'],
    merge(src, toParent, out) {
      const layer = src.boundary;
      if (!layer) return;
      const scale = MAPLIBRE_EXTENT / layer.extent;
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i);
        if (f.type !== 2) continue;
        const parts = f
          .loadGeometry()
          .flatMap((line) => clipLine(scaled(line, scale), MAPLIBRE_EXTENT))
          .map(toParent)
          .filter((p) => p.length > 1);
        if (parts.length) out.boundary.push({ type: 2, parts, props: pick(f.properties, ['admin_level', 'maritime', 'disputed']) });
      }
    },
  },
  streets: {
    layers: ['transportation_name'],
    merge(src, toParent, out) {
      const layer = src.transportation_name;
      if (!layer) return;
      const scale = MAPLIBRE_EXTENT / layer.extent;
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i);
        if (f.type !== 2 || !f.properties.name) continue;
        const props = pick(f.properties, ['name', 'name:en', 'name:latin', 'class', 'subclass', 'brunnel']);
        for (const line of f.loadGeometry().flatMap((l) => clipLine(scaled(l, scale), MAPLIBRE_EXTENT))) {
          const part = toParent(line);
          if (part.length > 1) out.transportation_name.push({ type: 2, parts: [part], props });
        }
      }
    },
    finish(out) {
      const groups = new Map<string, Feat[]>();
      for (const f of out.transportation_name) {
        const key = `${f.props?.name}|${f.props?.class}`;
        groups.set(key, [...(groups.get(key) ?? []), f]);
      }
      out.transportation_name = [...groups.values()].flatMap((feats) => joinLines(feats.map((f) => f.parts[0])).map((line): Feat => ({ type: 2, parts: [line], props: feats[0].props })));
    },
  },
  detail: {
    layers: DETAIL_LAYERS,
    merge(src, toParent, out) {
      for (const name of DETAIL_LAYERS) {
        const layer = src[name];
        if (!layer) continue;
        const scale = MAPLIBRE_EXTENT / layer.extent;
        for (let i = 0; i < layer.length; i++) {
          const f = layer.feature(i);
          const geom = f.loadGeometry();
          const p = geom[0]?.[0];
          if ((f.type !== 1 && f.type !== 2) || !p || outsideTile(p, layer.extent)) continue;
          const parts = f.type === 1 ? [toParent(scaled([p], scale))] : geom.map((line) => toParent(scaled(line, scale))).filter((l) => l.length > 1);
          if (parts.length) out[name].push({ type: f.type, parts, props: pick(f.properties, ['name', 'name:en', 'name:latin', 'class', 'subclass', 'rank', 'capital', 'ele']) });
        }
      }
    },
  },
};

const zigzag = (n: number) => (n << 1) ^ (n >> 31);
const command = (id: number, count: number) => id | (count << 3);

function encode(layers: TileLayers): ArrayBuffer {
  const pbf = new Pbf();
  for (const [name, feats] of Object.entries(layers)) {
    const keys: string[] = [], values: Value[] = [];
    const keyIndex = new Map<string, number>(), valueIndex = new Map<string, number>();
    pbf.writeMessage(3, (_: unknown, layerPbf: Pbf) => {
      layerPbf.writeVarintField(15, 2);
      layerPbf.writeStringField(1, name);
      for (const f of feats) {
        const tags: number[] = [];
        for (const [k, v] of Object.entries(f.props ?? {})) {
          if (!keyIndex.has(k)) keyIndex.set(k, keys.push(k) - 1);
          const vk = `${typeof v}:${v}`;
          if (!valueIndex.has(vk)) valueIndex.set(vk, values.push(v) - 1);
          tags.push(keyIndex.get(k)!, valueIndex.get(vk)!);
        }
        const geom: number[] = [];
        let cx = 0, cy = 0;
        for (const part of f.parts) {
          geom.push(command(MOVE_TO, 1), zigzag(part[0][0] - cx), zigzag(part[0][1] - cy));
          [cx, cy] = part[0];
          if (part.length > 1) geom.push(command(LINE_TO, part.length - 1));
          for (const [x, y] of part.slice(1)) {
            geom.push(zigzag(x - cx), zigzag(y - cy));
            [cx, cy] = [x, y];
          }
          if (f.type === 3) geom.push(command(CLOSE_PATH, 1));
        }
        layerPbf.writeMessage(2, (_: unknown, featurePbf: Pbf) => {
          if (tags.length) featurePbf.writePackedVarint(2, tags);
          featurePbf.writeVarintField(3, f.type);
          featurePbf.writePackedVarint(4, geom);
        }, null);
      }
      for (const k of keys) layerPbf.writeStringField(3, k);
      for (const v of values) {
        layerPbf.writeMessage(4, (_: unknown, valuePbf: Pbf) => {
          if (typeof v === 'string') valuePbf.writeStringField(1, v);
          else if (typeof v === 'boolean') valuePbf.writeBooleanField(7, v);
          else if (Number.isInteger(v)) valuePbf.writeSVarintField(6, v);
          else valuePbf.writeDoubleField(3, v);
        }, null);
      }
      layerPbf.writeVarintField(5, MAPLIBRE_EXTENT);
    }, null);
  }
  const bytes = pbf.finish();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function synthesise(kind: MergedKind, sourceZoom: number, z: number, x: number, y: number, signal: AbortSignal) {
  const { layers, merge, finish } = MERGERS[kind];
  const srcZ = Math.max(sourceZoom, Math.min(z, MAX_TILE_ZOOM));
  const n = 1 << (srcZ - z);
  const out: TileLayers = Object.fromEntries(layers.map((l) => [l, []]));
  await Promise.all(
    Array.from({ length: n * n }, async (_, i) => {
      const cx = i % n, cy = Math.floor(i / n);
      const tile = await fetchTile(srcZ, x * n + cx, y * n + cy, signal);
      if (!tile) return;
      const toParent = (pts: Pt[]) => {
        const res: Pt[] = [];
        for (const [px, py] of pts) {
          const q: Pt = [Math.round((px + cx * MAPLIBRE_EXTENT) / n), Math.round((py + cy * MAPLIBRE_EXTENT) / n)];
          const last = res[res.length - 1];
          if (!last || !samePoint(last, q)) res.push(q);
        }
        return res;
      };
      merge(tile.layers, toParent, out);
    }),
  );
  finish?.(out);
  return encode(out);
}

let registered = false;
export function registerTileProtocols() {
  if (registered) return;
  registered = true;
  for (const kind of Object.keys(MERGERS) as MergedKind[]) {
    maplibregl.addProtocol(kind, async (params, abort) => {
      const [src, z, x, y] = params.url.slice(`${kind}://`.length).split('/').map(Number);
      return { data: await synthesise(kind, src, z, x, y, abort.signal) };
    });
  }
}
