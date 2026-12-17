import type { Settings } from './settings';
import { posterMargins, type Rect } from './poster';

export type Ring = [number, number][];
type LngLat = [number, number];

export const placeOnly = (s: Settings) => s.target.placeOnly && s.target.limits.length > 0;

const mercatorY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

export function projectLimits(limits: number[][][][], project: (at: LngLat) => [number, number]): Ring[] {
  return limits.flatMap((poly) => poly.map((ring) => ring.map((p) => project(p as LngLat))));
}

export function traceLimits(ctx: CanvasRenderingContext2D, rings: Ring[]) {
  for (const ring of rings) {
    ring.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }
}

export function insideLimits(rings: Ring[], x: number, y: number) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

export function limitsBounds(limits: number[][][][]): [LngLat, LngLat] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const poly of limits) {
    for (const [lng, lat] of poly[0] ?? []) {
      w = Math.min(w, lng);
      e = Math.max(e, lng);
      s = Math.min(s, lat);
      n = Math.max(n, lat);
    }
  }
  return [[w, s], [e, n]];
}

export function fillFraction(s: Settings, rotated: boolean) {
  const [[w, south], [e, north]] = limitsBounds(s.target.limits);
  const place = ((e - w) * Math.PI) / 180 / (mercatorY(north) - mercatorY(south));
  const W = rotated ? s.export.height : s.export.width, H = rotated ? s.export.width : s.export.height;
  const { mapWidth, mapHeight } = posterMargins(s, W, H);
  const frame = mapWidth / mapHeight;
  return Math.min(place / frame, frame / place);
}

function clipPastLimits(ctx: CanvasRenderingContext2D, rings: Ring[], area: Rect) {
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.width, area.height);
  ctx.clip();
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.width, area.height);
  traceLimits(ctx, rings);
  ctx.clip('evenodd');
}

export function drawLimits(ctx: CanvasRenderingContext2D, rings: Ring[], area: Rect, s: Settings, k: { pt: number; css: number }) {
  const { edge, outside } = s.target;
  const bg = outside === 'paper' ? s.palette.paper : '#ffffff';
  const ink = s.poster.textColor;
  const bw = Math.max(0.5, s.poster.borderWidth * k.pt);
  const stroke = (color: string, width: number, alpha = 1) => {
    if (width <= 0) return;
    ctx.beginPath();
    traceLimits(ctx, rings);
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.stroke();
  };

  ctx.save();
  clipPastLimits(ctx, rings, area);
  ctx.globalAlpha = edge === 'ghost' ? 0.8 : 1;
  ctx.fillStyle = bg;
  ctx.fillRect(area.x, area.y, area.width, area.height);
  ctx.lineJoin = 'round';
  if (edge === 'rule') {
    const gap = bw * 4;
    stroke(ink, 2 * (gap + bw * 2.5));
    stroke(bg, 2 * gap);
  } else if (edge === 'rings') {
    const W = s.water;
    const lw = Math.max(0.25, W.lineWidth * k.css);
    const offsets: number[] = [];
    for (let d = 0, step = W.spacing * k.css; offsets.length < W.rings; step *= W.growth) offsets.push((d += step));
    for (let i = offsets.length - 1; i >= 0; i--) {
      stroke(s.palette.waterLines, 2 * offsets[i] + lw, W.opacity * Math.pow(1 - i / offsets.length, W.falloff));
      stroke(bg, 2 * offsets[i] - lw);
    }
  }
  if (edge !== 'none') stroke(ink, 2 * bw);
  ctx.restore();
}
