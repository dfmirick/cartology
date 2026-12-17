import fs from 'node:fs/promises';
import path from 'node:path';

export const fontFile = (name) => name.replace(/ /g, '-') + '.ttf';

export async function addToManifest(outDir, names) {
  const file = path.join(outDir, 'fonts.json');
  const list = await fs.readFile(file, 'utf8').then(JSON.parse).catch(() => []);
  for (const n of names) if (!list.includes(n)) list.push(n);
  await fs.writeFile(file, JSON.stringify(list, null, 2));
  return list;
}
