import type { Settings } from './settings';

export interface Adjust {
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
  warmth: number;
  fade: number;
}

const HEX = /^#[0-9a-f]{6}$/i;

const clamp = (v: number) => Math.max(0, Math.min(1, v));

export function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const unit = (hex: string) => rgb(hex).map((v) => v / 255);

const toHex = (color: number[]) => '#' + color.map((v) => Math.round(clamp(v) * 255).toString(16).padStart(2, '0')).join('');

function toHsl([r, g, b]: number[]) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl([h, s, l]: number[]) {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)];
}

function adjustColor(hex: string, a: Adjust, paper?: number[]): string {
  let c = unit(hex);
  if (a.hue || a.saturation) {
    const [h, s, l] = toHsl(c);
    c = fromHsl([(h + a.hue + 360) % 360, clamp(s * (1 + a.saturation)), l]);
  }
  if (a.warmth) c = [c[0] + a.warmth * 0.08, c[1] + a.warmth * 0.02, c[2] - a.warmth * 0.1];
  if (a.contrast) {
    const k = a.contrast >= 0 ? 1 + a.contrast * 1.5 : 1 + a.contrast;
    c = c.map((v) => (v - 0.5) * k + 0.5);
  }
  if (a.brightness > 0) c = c.map((v) => v + (1 - v) * a.brightness);
  else if (a.brightness < 0) c = c.map((v) => v * (1 + a.brightness));
  if (a.fade && paper) c = c.map((v, i) => v + (paper[i] - v) * a.fade);
  return toHex(c);
}

function mapColors(v: unknown, f: (hex: string) => string): unknown {
  if (typeof v === 'string') return HEX.test(v) ? f(v) : v;
  if (Array.isArray(v)) return v.map((x) => mapColors(x, f));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mapColors(x, f)]));
  return v;
}

export function effective(s: Settings): Settings {
  const a = s.adjust;
  if (!a.brightness && !a.contrast && !a.saturation && !a.hue && !a.warmth && !a.fade) return s;
  const paperHex = adjustColor(s.palette.paper, { ...a, fade: 0 });
  const paper = unit(paperHex);
  const out = mapColors(s, (hex) => adjustColor(hex, a, paper)) as Settings;
  out.palette.paper = paperHex;
  return out;
}
