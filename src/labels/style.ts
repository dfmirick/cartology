import { LABEL_SIZE, type BoxShape, type LabelCase, type Settings } from '../settings';
import { faceFor } from '../fonts';

export type LabelKey = 'capital' | 'city' | 'town' | 'village' | 'suburb' | 'island' | 'peak' | 'water' | 'street' | 'poi';

const SPACING: Record<LabelKey, number> = { capital: 1.5, city: 1.4, town: 1.2, village: 1, suburb: 0.8, island: 0.6, peak: 0.3, water: 1, street: 0.4, poi: 0.3 };

export const SMALL_CAPS = 0.78;

export interface LabelLook {
  font: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  case: LabelCase;
  size: number;
  spacing: number;
  curve: number;
  halo: { color: string; width: number; blur: number; opacity: number };
  box: TextBox;
}

export interface TextBox {
  shape: BoxShape;
  color: string;
  opacity: number;
  padding: number;
}

const ROUNDNESS = 0.3;
const ARC_STEPS = 6;
const EDGE_STEPS = 16;

export function boxOutline(u0: number, u1: number, v0: number, v1: number, shape: BoxShape): [number, number][] {
  const r = shape === 'rounded' ? Math.min(u1 - u0, v1 - v0) * ROUNDNESS : 0;
  const points: [number, number][] = [];
  const corner = (cu: number, cv: number, from: number) => {
    if (!r) return points.push([cu, cv]);
    for (let i = 0; i <= ARC_STEPS; i++) {
      const a = from + (i / ARC_STEPS) * (Math.PI / 2);
      points.push([cu + r * Math.cos(a), cv + r * Math.sin(a)]);
    }
  };
  const edge = (from: number, to: number, v: number) => {
    for (let i = 1; i < EDGE_STEPS; i++) points.push([from + ((to - from) * i) / EDGE_STEPS, v]);
  };
  corner(u0 + r, v0 + r, Math.PI);
  edge(u0 + r, u1 - r, v0);
  corner(u1 - r, v0 + r, -Math.PI / 2);
  corner(u1 - r, v1 - r, 0);
  edge(u1 - r, u0 + r, v1);
  corner(u0 + r, v1 - r, Math.PI / 2);
  return points;
}

export function alongCurve(u: number, v: number, base: (u: number) => { x: number; y: number; slope: number }): [number, number] {
  const { x, y, slope } = base(u);
  const n = Math.hypot(1, slope);
  return [x - (v * slope) / n, y + v / n];
}

export const defaultSize = (s: Settings, k: LabelKey) => s.labels.style.size * LABEL_SIZE[k];

export const defaultSpacing = (s: Settings, k: LabelKey) => s.labels.style.letterSpacing * SPACING[k];

export function labelLook(s: Settings, k: LabelKey): LabelLook {
  const base = s.labels.style;
  const own = s.labels[k];
  const bold = own.bold ?? base.bold;
  const italic = own.italic ?? base.italic;
  return {
    font: faceFor(own.font ?? base.font, bold, italic),
    bold,
    italic,
    underline: own.underline ?? base.underline,
    case: own.case ?? base.case,
    size: own.size ?? defaultSize(s, k),
    spacing: own.letterSpacing ?? defaultSpacing(s, k),
    curve: k === 'poi' || k === 'street' ? 0 : (own.curve ?? base.curve),
    halo: { color: own.haloColor ?? s.palette.halo, width: own.haloWidth ?? base.haloWidth, blur: own.haloBlur ?? base.haloBlur, opacity: own.haloOpacity ?? base.haloOpacity },
    box: { shape: own.box ?? base.box, color: own.boxColor ?? base.boxColor, opacity: own.boxOpacity ?? base.boxOpacity, padding: own.boxPadding ?? base.boxPadding },
  };
}

export const transformFor = (c: LabelCase) => (c === 'lower' ? 'lowercase' : c === 'title' ? 'none' : 'uppercase');

export function cased(text: string, c: LabelCase) {
  return c === 'lower' ? text.toLowerCase() : c === 'title' ? text : text.toUpperCase();
}

export function capRuns(text: string, c: LabelCase): string[] {
  if (c !== 'small') return [cased(text, c)];
  const runs: string[] = [];
  for (const word of cased(text, c).split(/(?<=\s)/)) {
    const [first = '', ...rest] = [...word];
    runs.push(first, rest.join(''));
  }
  return runs;
}

export function charScales(text: string, c: LabelCase): { ch: string; scale: number }[] {
  return capRuns(text, c).flatMap((run, i) => [...run].map((ch) => ({ ch, scale: i % 2 ? SMALL_CAPS : 1 })));
}
