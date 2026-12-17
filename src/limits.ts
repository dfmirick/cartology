import type { Settings } from './settings';
import type { Rect } from './poster';

// Place only: the map stops at the searched place's limits (settings target.limits). The preview and the
// export both draw the map whole, then paint over everything past the limits with drawLimits().

export type Ring = [number, number][];
type LngLat = [number, number];

/** Whether Place only has limits to stop at (a searched point or road has none). */
export const placeOnly = (s: Settings) => s.target.placeOnly && s.target.limits.length > 0;

/** Every ring of the limits (outer edges and holes alike) in screen or canvas px. */
export function projectLimits(limits: number[][][][], project: (at: LngLat) => [number, number]): Ring[] {
  return limits.flatMap((poly) => poly.map((ring) => ring.map((p) => project(p as LngLat))));
}

export function traceLimits(ctx: CanvasRenderingContext2D, rings: Ring[]) {
  for (const ring of rings) {
    ring.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }
}

/** Even-odd, so holes in the limits (enclaves of another place) count as outside. */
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

/** South-west and north-east corners of the limits' outer edges. */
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

/** How much of the map area the fitted limits fill (their extent on the tighter side), upright or rotated. */
export function fillFraction(s: Settings, rotated: boolean) {
  const [[w, south], [e, north]] = limitsBounds(s.target.limits);
  const y = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const place = ((e - w) * Math.PI) / 180 / (y(north) - y(south));
  const W = rotated ? s.export.height : s.export.width, H = rotated ? s.export.width : s.export.height;
  // As poster.ts posterLayout clamps the margins.
  const m = s.poster.margins;
  const mapW = W - Math.min(m.left, W * 0.45) - Math.min(m.right, W * 0.45);
  const mapH = H - Math.min(m.top, H * 0.45) - Math.min(m.bottom, H * 0.45);
  const frame = mapW / mapH;
  return Math.min(place / frame, frame / place);
}

/**
 * Paints the map area past the limits: the outside colour (faded for Ghost), then the edge, kept outside so the
 * place itself is never covered. `s` must be effective settings; k gives device px per point and per map CSS px.
 */
export function drawLimits(ctx: CanvasRenderingContext2D, rings: Ring[], area: Rect, s: Settings, k: { pt: number; css: number }) {
  const t = s.target;
  const bg = t.outside === 'paper' ? s.palette.paper : '#ffffff';
  const ink = s.poster.textColor;
  const bw = Math.max(0.5, s.poster.borderWidth * k.pt); // as poster.ts draws the neatline
  ctx.save();
  // The map area first: on its own, even-odd would also admit the parts of the limits that stick out past it.
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.width, area.height);
  ctx.clip();
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.width, area.height);
  traceLimits(ctx, rings);
  ctx.clip('evenodd');
  ctx.globalAlpha = t.edge === 'ghost' ? 0.8 : 1;
  ctx.fillStyle = bg;
  ctx.fillRect(area.x, area.y, area.width, area.height);

  // Strokes centred on the limits, half of each hidden by the clip: drawn widest first, each paper stroke
  // leaves a band of the stroke before it showing, at a set distance out from the limits.
  ctx.lineJoin = 'round';
  const stroke = (color: string, width: number, alpha = 1) => {
    if (width <= 0) return;
    ctx.beginPath();
    traceLimits(ctx, rings);
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  if (t.edge === 'rule') {
    // The neatline's double rule (poster.ts): a thin line at the edge, a heavy one four weights out.
    const gap = bw * 4;
    stroke(ink, 2 * (gap + bw * 2.5));
    stroke(bg, 2 * gap);
  } else if (t.edge === 'rings') {
    // Rings like the water's, with its spacing, growth, line width, count and fade.
    const W = s.water;
    const lw = Math.max(0.25, W.lineWidth * k.css);
    const at: number[] = [];
    for (let i = 0, d = 0, step = W.spacing * k.css; i < W.rings; i++, step *= W.growth) at.push((d += step));
    for (let i = at.length - 1; i >= 0; i--) {
      stroke(s.palette.waterLines, 2 * at[i] + lw, W.opacity * Math.pow(1 - i / at.length, W.falloff));
      stroke(bg, 2 * at[i] - lw);
    }
  }
  if (t.edge !== 'none') stroke(ink, 2 * bw);
  ctx.restore();
}
