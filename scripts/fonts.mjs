import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addToManifest, fontFile } from './fonts-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'scripts/.cache');
const OUT = path.join(ROOT, 'public/fonts');
const GOOGLE_FONTS_OFL = 'https://raw.githubusercontent.com/google/fonts/main/ofl/';
const LABEL_FONTS = [
  { name: 'IM Fell English Regular', file: 'imfellenglish/IMFeENrm28P.ttf' },
  { name: 'IM Fell English Italic', file: 'imfellenglish/IMFeENit28P.ttf' },
  { name: 'IM Fell English SC Regular', file: 'imfellenglishsc/IMFeENsc28P.ttf' },
  { name: 'IM Fell DW Pica Regular', file: 'imfelldwpica/IMFePIrm28P.ttf' },
  { name: 'IM Fell DW Pica Italic', file: 'imfelldwpica/IMFePIit28P.ttf' },
  { name: 'Old Standard TT Regular', file: 'oldstandardtt/OldStandard-Regular.ttf' },
  { name: 'Old Standard TT Italic', file: 'oldstandardtt/OldStandard-Italic.ttf' },
  { name: 'Old Standard TT Bold', file: 'oldstandardtt/OldStandard-Bold.ttf' },
  { name: 'Libre Caslon Text Regular', file: 'librecaslontext/LibreCaslonText[wght].ttf' },
  { name: 'Libre Caslon Text Italic', file: 'librecaslontext/LibreCaslonText-Italic[wght].ttf' },
  { name: 'Libre Caslon Text Bold', file: 'librecaslontext/LibreCaslonText[wght].ttf' },
  { name: 'Libre Caslon Text Bold Italic', file: 'librecaslontext/LibreCaslonText-Italic[wght].ttf' },
  { name: 'Jost Medium', file: 'jost/Jost[wght].ttf' },
  { name: 'Jost Medium Italic', file: 'jost/Jost-Italic[wght].ttf' },
  { name: 'Jost Bold', file: 'jost/Jost[wght].ttf' },
  { name: 'Jost Bold Italic', file: 'jost/Jost-Italic[wght].ttf' },
];
const UI_FONTS = [
  { name: 'Inter', file: 'inter/Inter[opsz,wght].ttf' },
  { name: 'Inter-Italic', file: 'inter/Inter-Italic[opsz,wght].ttf' },
];

async function fetchFont(file) {
  const cached = path.join(CACHE, file.replace(/[\/\[\]]/g, '_'));
  try {
    return await fs.readFile(cached);
  } catch {}
  const url = GOOGLE_FONTS_OFL + file.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download ${url}: ${res.status}`);
  const ttf = Buffer.from(await res.arrayBuffer());
  await fs.mkdir(CACHE, { recursive: true });
  await fs.writeFile(cached, ttf);
  return ttf;
}

async function saveFonts(dir, fonts) {
  await fs.mkdir(path.join(OUT, dir), { recursive: true });
  for (const f of fonts) {
    await fs.writeFile(path.join(OUT, dir, fontFile(f.name)), await fetchFont(f.file));
    console.log(f.name);
  }
}

await saveFonts('ttf', LABEL_FONTS);
await addToManifest(OUT, LABEL_FONTS.map((f) => f.name));
await saveFonts('ui', UI_FONTS);
