import type { Settings } from './settings';

function hash(x: number, y: number) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) & 0xffff) / 0xffff;
}

function mottle(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(xi + 9000, yi), b = hash(xi + 9001, yi), c = hash(xi + 9000, yi + 1), d = hash(xi + 9001, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function drawGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pxRatio: number,
  s: Settings,
  origin: [number, number] = [0, 0],
) {
  const amount = s.paper.grain;
  if (amount <= 0) return;
  const cell = Math.max(0.5, s.paper.grainSize);
  const cols = Math.ceil(w / (cell * pxRatio)) + 1;
  const rows = Math.ceil(h / (cell * pxRatio)) + 1;
  const ox = Math.floor(origin[0] / cell), oy = Math.floor(origin[1] / cell);
  const mottleWavelength = 40 / cell;
  const grain = document.createElement('canvas');
  grain.width = cols;
  grain.height = rows;
  const grainCtx = grain.getContext('2d')!;
  const img = grainCtx.createImageData(cols, rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const gx = x + ox, gy = y + oy;
      const dark = amount * (hash(gx, gy) * 38 + mottle(gx / mottleWavelength, gy / mottleWavelength) * 30);
      const i = (y * cols + x) * 4;
      img.data[i] = 255 - dark;
      img.data[i + 1] = 255 - dark * 1.05;
      img.data[i + 2] = 255 - dark * 1.2;
      img.data[i + 3] = 255;
    }
  }
  grainCtx.putImageData(img, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.imageSmoothingEnabled = true;
  const offX = (origin[0] / cell - ox) * cell * pxRatio;
  const offY = (origin[1] / cell - oy) * cell * pxRatio;
  ctx.drawImage(grain, -offX, -offY, cols * cell * pxRatio, rows * cell * pxRatio);
  ctx.restore();
}
