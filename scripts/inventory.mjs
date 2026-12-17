import { VectorTile } from '@mapbox/vector-tile';
import Pbf from 'pbf';

const GEOMETRY = { 1: 'point', 2: 'line', 3: 'polygon' };
const OPTION_FIELDS = { transportation: ['subclass', 'service', 'brunnel'], boundary: ['admin_level'], waterway: ['intermittent'], water: ['intermittent'], landcover: ['subclass'] };

const [lon = -71.06, lat = 42.36, z = 14] = process.argv.slice(2).map(Number);
const n = 2 ** z;
const latRad = (lat * Math.PI) / 180;
const tileX = Math.floor(((lon + 180) / 360) * n);
const tileY = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);

const template = (await (await fetch('https://tiles.openfreemap.org/planet')).json()).tiles[0];
const counts = {};
for (let dx = -1; dx <= 1; dx++) {
  for (let dy = -1; dy <= 1; dy++) {
    const res = await fetch(template.replace('{z}', z).replace('{x}', tileX + dx).replace('{y}', tileY + dy));
    if (!res.ok) continue;
    const tile = new VectorTile(new Pbf(new Uint8Array(await res.arrayBuffer())));
    for (const [name, layer] of Object.entries(tile.layers)) {
      counts[name] ??= {};
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i);
        const p = f.properties;
        const options = (OPTION_FIELDS[name] ?? []).map((k) => (p[k] === undefined ? null : `${k}=${p[k]}`));
        const key = [GEOMETRY[f.type], p.class ?? '(no class)', ...options].filter(Boolean).join(' ');
        counts[name][key] = (counts[name][key] ?? 0) + 1;
      }
    }
  }
}

for (const [name, c] of Object.entries(counts).sort()) {
  console.log(`\n${name}`);
  for (const [k, v] of Object.entries(c).sort((a, b) => b[1] - a[1])) console.log(`  ${String(v).padStart(5)}  ${k}`);
}
