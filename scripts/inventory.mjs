// Lists the classes that real tiles carry around a point, for the coverage check in
// docs/layer-framework.md. Any class missing from the framework's tables is a gap.
// Usage: npm run inventory -- [lon] [lat] [zoom]   (defaults: central Boston at 14)

import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';

const [lon = -71.06, lat = 42.36, z = 14] = process.argv.slice(2).map(Number);
const GEOM = { 1: 'point', 2: 'line', 3: 'polygon' };
// Fields that split a class into options; printed alongside it.
const SPLITS = { transportation: ['subclass', 'service', 'brunnel'], boundary: ['admin_level'], waterway: ['intermittent'], water: ['intermittent'], landcover: ['subclass'] };

const n = 2 ** z;
const r = (lat * Math.PI) / 180;
const x0 = Math.floor(((lon + 180) / 360) * n);
const y0 = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);

const template = (await (await fetch('https://tiles.openfreemap.org/planet')).json()).tiles[0];
const counts = {};
// A 3×3 block of tiles around the point.
for (let dx = -1; dx <= 1; dx++) {
  for (let dy = -1; dy <= 1; dy++) {
    const url = template.replace('{z}', z).replace('{x}', x0 + dx).replace('{y}', y0 + dy);
    const res = await fetch(url);
    if (!res.ok) continue;
    const tile = new VectorTile(new Pbf(new Uint8Array(await res.arrayBuffer())));
    for (const [name, layer] of Object.entries(tile.layers)) {
      counts[name] ??= {};
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i);
        const p = f.properties;
        const key = [GEOM[f.type], p.class ?? '(no class)', ...(SPLITS[name] ?? []).map((k) => (p[k] === undefined ? null : `${k}=${p[k]}`))].filter(Boolean).join(' ');
        counts[name][key] = (counts[name][key] ?? 0) + 1;
      }
    }
  }
}

for (const [name, c] of Object.entries(counts).sort()) {
  console.log(`\n${name}`);
  for (const [k, v] of Object.entries(c).sort((a, b) => b[1] - a[1])) console.log(`  ${String(v).padStart(5)}  ${k}`);
}
