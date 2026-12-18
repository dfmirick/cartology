import { defineConfig, type Plugin } from 'vite';
import path from 'node:path';
import fs from 'node:fs/promises';
import { addToManifest, fontFile } from './scripts/fonts-lib.mjs';

interface FamilyInfo {
  family: string;
  category: string;
  variants: { id: string; label: string }[];
  popularity: number;
}

const FONTS_DIR = path.resolve(import.meta.dirname, 'public/fonts');
const TTF_DIR = path.join(FONTS_DIR, 'ttf');
const TRUETYPE_USER_AGENT = 'node';
const WEIGHT_NAMES: Record<number, string> = { 100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black' };

const variantLabel = (v: string) => {
  const w = parseInt(v, 10);
  return v.endsWith('i') ? (w === 400 ? 'Italic' : `${WEIGHT_NAMES[w] ?? w} Italic`) : (WEIGHT_NAMES[w] ?? String(w));
};

const json = (res: any, status: number, body: unknown) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
};

async function truetypeUrl(family: string, variant: string) {
  const italic = variant.endsWith('i') ? 1 : 0;
  const weight = parseInt(variant, 10);
  const cssUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}:ital,wght@${italic},${weight}`;
  const css = await (await fetch(cssUrl, { headers: { 'User-Agent': TRUETYPE_USER_AGENT } })).text();
  return css.match(/url\((https:[^)]+)\)\s*format\('truetype'\)/)?.[1];
}

function googleFonts(): Plugin {
  let catalog: FamilyInfo[] | null = null;

  async function loadCatalog(): Promise<FamilyInfo[]> {
    if (catalog) return catalog;
    const text = await (await fetch('https://fonts.google.com/metadata/fonts')).text();
    const data = JSON.parse(text.replace(/^\)\]\}'\s*/, ''));
    return (catalog = data.familyMetadataList.map((f: any) => ({
      family: f.family,
      category: f.category,
      variants: Object.keys(f.fonts).map((id) => ({ id, label: variantLabel(id) })),
      popularity: f.popularity,
    })));
  }

  return {
    name: 'google-fonts',
    configureServer(server) {
      server.middlewares.use('/api/google-fonts', async (_req, res) => {
        try {
          json(res, 200, await loadCatalog());
        } catch (e) {
          json(res, 502, { error: String(e) });
        }
      });

      server.middlewares.use('/api/fonts/add', async (req, res) => {
        if (req.method !== 'POST') return json(res, 405, { error: 'POST only' });
        try {
          let body = '';
          for await (const chunk of req) body += chunk;
          const { family, variant } = JSON.parse(body) as { family: string; variant: string };
          const info = (await loadCatalog()).find((f) => f.family === family);
          if (!info?.variants.some((v) => v.id === variant)) return json(res, 400, { error: 'Unknown family or variant' });
          const url = await truetypeUrl(family, variant);
          if (!url) return json(res, 502, { error: 'Google did not return a TrueType file for that font' });
          const ttf = Buffer.from(await (await fetch(url)).arrayBuffer());
          const name = `${family} ${variantLabel(variant)}`;
          await fs.mkdir(TTF_DIR, { recursive: true });
          await fs.writeFile(path.join(TTF_DIR, fontFile(name)), ttf);
          json(res, 200, { name, fonts: await addToManifest(FONTS_DIR, [name]) });
        } catch (e) {
          json(res, 500, { error: String(e) });
        }
      });
    },
  };
}

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1500 },
  plugins: [googleFonts()],
  server: {
    watch: { ignored: ['**/public/fonts/**'] },
  },
});
