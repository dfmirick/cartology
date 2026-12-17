import type { Map as MLMap } from 'maplibre-gl';
import type { Pattern } from '../settings';

export function patternId(kind: Pattern, color: string, spacing: number, width: number) {
  return `pat:${kind}:${color.replace('#', '')}:${spacing}:${width}`;
}

function context(size: number) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c.getContext('2d')!;
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function lines(kind: string, color: string, spacing: number, width: number, pr: number) {
  const diagonal = kind.startsWith('hatch') || kind === 'crosshatch';
  const s = Math.max(2, Math.round((diagonal ? spacing * Math.SQRT2 : spacing) * pr));
  const ctx = context(s);
  ctx.strokeStyle = `#${color}`;
  ctx.lineWidth = Math.max(0.5, width * pr);
  ctx.lineCap = 'square';
  const stroke = (x0: number, y0: number, x1: number, y1: number) => {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };
  if (kind === 'hatch' || kind === 'crosshatch') for (const o of [-s, 0, s]) stroke(o, s, o + s, 0);
  if (kind === 'hatch-back' || kind === 'crosshatch') for (const o of [-s, 0, s]) stroke(o, 0, o + s, s);
  if (kind === 'horizontal') stroke(0, s / 2, s, s / 2);
  if (kind === 'vertical') stroke(s / 2, 0, s / 2, s);
  return ctx;
}

function dots(staggered: boolean, color: string, spacing: number, width: number, pr: number) {
  const cell = Math.max(2, Math.round(spacing * pr));
  const ctx = context(cell * (staggered ? 2 : 1));
  ctx.fillStyle = `#${color}`;
  const r = Math.max(0.6, (width * pr) / 2);
  dot(ctx, cell / 2, cell / 2, r);
  if (staggered) dot(ctx, cell * 1.5, cell * 1.5, r);
  return ctx;
}

function stipple(color: string, spacing: number, width: number, pr: number) {
  const size = Math.round(spacing * 3 * pr);
  const ctx = context(size);
  ctx.fillStyle = `#${color}`;
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const r = Math.max(0.5, (width * pr) / 2);
  for (let i = 0; i < 9; i++) dot(ctx, random() * size, random() * size, r * (0.7 + random() * 0.6));
  return ctx;
}

function tile(kind: string, color: string, spacing: number, width: number, pr: number) {
  if (kind === 'stipple') return stipple(color, spacing, width, pr);
  if (kind === 'dots' || kind === 'dots-offset') return dots(kind === 'dots-offset', color, spacing, width, pr);
  return lines(kind, color, spacing, width, pr);
}

export function attachPatterns(map: MLMap) {
  map.setMissingStyleImageResolver((id) => {
    if (!id.startsWith('pat:') || map.hasImage(id)) return;
    const [, kind, color, spacing, width] = id.split(':');
    const pr = map.getPixelRatio();
    const ctx = tile(kind, color, +spacing, +width, pr);
    map.addImage(id, ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height), { pixelRatio: pr });
  });
}
