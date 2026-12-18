const WEIGHTS: [RegExp, string][] = [
  [/\b(extra|ultra) ?black\b/i, '950'],
  [/\b(black|heavy)\b/i, '900'],
  [/\b(extra|ultra) ?bold\b/i, '800'],
  [/\b(semi|demi) ?bold\b/i, '600'],
  [/\bbold\b/i, '700'],
  [/\bmedium\b/i, '500'],
  [/\b(normal|regular)\b/i, '400'],
  [/\b(extra|ultra) ?light\b/i, '200'],
  [/\blight\b/i, '300'],
  [/\b(thin|hairline)\b/i, '100'],
];

const STYLE_SUFFIX = /(\s+(regular|italic|oblique|bold|medium|light|thin|hairline|black|heavy|book|semibold|demibold|extrabold|ultrabold|extralight|ultralight|extra|ultra|semi|demi))+$/i;

const loaded = new Map<string, Promise<void>>();

let faces: string[] = [];

function fontWeight(name: string): string {
  return WEIGHTS.find(([pattern]) => pattern.test(name))?.[1] ?? 'normal';
}

function fontStyle(name: string): string {
  return /italic/i.test(name) ? 'italic' : /oblique/i.test(name) ? 'oblique' : 'normal';
}

export function parseFace(name: string) {
  return { family: name.trim().replace(STYLE_SUFFIX, ''), bold: +fontWeight(name) >= 600, italic: fontStyle(name) !== 'normal' };
}

export function setFaces(list: string[]) {
  faces = [...list];
}

export function families() {
  return [...new Set(faces.map((face) => parseFace(face).family))].sort((a, b) => a.localeCompare(b));
}

export function faceFor(family: string, bold: boolean, italic: boolean) {
  const candidates = faces.filter((face) => parseFace(face).family === family);
  if (!candidates.length) return `${family} ${bold && italic ? 'Bold Italic' : bold ? 'Bold' : italic ? 'Italic' : 'Regular'}`;
  const distance = (face: string) => Math.abs((+fontWeight(face) || 400) - (bold ? 700 : 400)) + ((fontStyle(face) !== 'normal') !== italic ? 1000 : 0);
  return candidates.reduce((best, face) => (distance(face) < distance(best) ? face : best));
}

export function cssFont(name: string, size: number) {
  return `${fontStyle(name)} ${fontWeight(name)} ${size}px "${name}"`;
}

function loadFont(name: string): Promise<void> {
  const url = `${import.meta.env.BASE_URL}fonts/ttf/${encodeURIComponent(name.replace(/ /g, '-'))}.ttf`;
  return new FontFace(name, `url("${url}")`, { weight: fontWeight(name), style: fontStyle(name) }).load().then(
    (face) => void document.fonts.add(face),
    () => console.warn(`Font "${name}" could not be loaded from ${url}`),
  );
}

export function loadFonts(names: string[]): Promise<void> {
  return Promise.all(
    names.map((name) => {
      const font = loaded.get(name) ?? loadFont(name);
      loaded.set(name, font);
      return font;
    }),
  ).then(() => undefined);
}
