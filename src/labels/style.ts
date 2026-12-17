import { LABEL_SIZE, type LabelCase, type LabelClass, type Settings } from '../settings';
import { faceFor } from '../fonts';

// A label class's lettering: its own settings where it has them, the Default's (labels.style) otherwise.

export type LabelKey = 'capital' | 'city' | 'town' | 'village' | 'suburb' | 'island' | 'peak' | 'water' | 'street' | 'poi';

/** Each class tracks the Default's letter spacing by its own factor: capitals wide, hills and street names tight. */
export const SPACING: Record<LabelKey, number> = { capital: 1.5, city: 1.4, town: 1.2, village: 1, suburb: 0.8, island: 0.6, peak: 0.3, water: 1, street: 0.4, poi: 0.3 };

/** Small caps: the rest of each word at this fraction of its first letter. */
export const SMALL_CAPS = 0.78;

export interface LabelLook {
  font: string; // face name
  bold: boolean;
  italic: boolean;
  underline: boolean;
  case: LabelCase;
  size: number; // px at zoom 12
  spacing: number; // em
  curve: number; // -1..1; always 0 for places of interest, whose text sits beside a dot
  halo: { color: string; width: number; blur: number; opacity: number };
}

/** What a class follows when it has no size of its own. */
export const defaultSize = (s: Settings, k: LabelKey) => s.labels.style.size * LABEL_SIZE[k];

/** What a class follows when it has no letter spacing of its own. */
export const defaultSpacing = (s: Settings, k: LabelKey) => s.labels.style.letterSpacing * SPACING[k];

export function labelLook(s: Settings, k: LabelKey): LabelLook {
  const d = s.labels.style;
  const c: LabelClass = s.labels[k];
  const bold = c.bold ?? d.bold;
  const italic = c.italic ?? d.italic;
  return {
    font: faceFor(c.font ?? d.font, bold, italic),
    bold,
    italic,
    underline: c.underline ?? d.underline,
    case: c.case ?? d.case,
    size: c.size ?? defaultSize(s, k),
    spacing: c.letterSpacing ?? defaultSpacing(s, k),
    curve: k === 'poi' || k === 'street' ? 0 : (c.curve ?? d.curve),
    halo: { color: c.haloColor ?? s.palette.halo, width: c.haloWidth ?? d.haloWidth, blur: c.haloBlur ?? d.haloBlur, opacity: c.haloOpacity ?? d.haloOpacity },
  };
}

/** MapLibre's text-transform for a case. Title case keeps the name as written; small caps are capitals. */
export const transformFor = (c: LabelCase) => (c === 'lower' ? 'lowercase' : c === 'title' ? 'none' : 'uppercase');

export function cased(text: string, c: LabelCase) {
  return c === 'lower' ? text.toLowerCase() : c === 'title' ? text : text.toUpperCase();
}

/** Text runs that alternate full size and small: each word's first letter, then the rest of it. Plain text is one run. */
export function capRuns(text: string, c: LabelCase): string[] {
  if (c !== 'small') return [cased(text, c)];
  const runs: string[] = [];
  for (const word of cased(text, c).split(/(?<=\s)/)) {
    const [first = '', ...rest] = [...word];
    runs.push(first, rest.join(''));
  }
  return runs;
}

/** The scale of each character, for measuring and per-letter labels. */
export function charScales(text: string, c: LabelCase): { ch: string; scale: number }[] {
  return capRuns(text, c).flatMap((run, i) => [...run].map((ch) => ({ ch, scale: i % 2 ? SMALL_CAPS : 1 })));
}
