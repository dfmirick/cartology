export interface WaterParams {
  spacing: number;
  growth: number;
  lineWidth: number;
  rings: number;
  falloff: number;
  opacity: number;
  shoreWidth: number;
  jitter: number;
  jitterScale: number;
  fillOpacity: number;
  paperColor: [number, number, number];
  waterColor: [number, number, number];
  lineColor: [number, number, number];
  drawLines: boolean;
}

export interface WaterRequest {
  id: number;
  mask: Uint8Array;
  mw: number;
  mh: number;
  scale: number;
  cropX: number;
  cropY: number;
  outW: number;
  outH: number;
  pxRatio: number;
  noiseOffset: [number, number];
  params: WaterParams;
}

export interface WaterResponse {
  id: number;
  pixels: Uint8ClampedArray<ArrayBuffer>;
}

const INF = 1e20;

function edt1d(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s: number;
    do {
      const r = v[k];
      s = (f[q] + q * q - (f[r] + r * r)) / (2 * q - 2 * r);
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    d[q] = (q - r) * (q - r) + f[r];
  }
}

function squaredEdtInPlace(grid: Float32Array, w: number, h: number) {
  const n = Math.max(w, h);
  const f = new Float32Array(n);
  const d = new Float32Array(n);
  const v = new Int32Array(n);
  const z = new Float32Array(n + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) f[x] = grid[row + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) grid[row + x] = d[x];
  }
}

function signedDistance(mask: Uint8Array, w: number, h: number): Float32Array {
  const size = w * h;
  const toLand = new Float32Array(size);
  const toWater = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const a = mask[i] / 255;
    if (a >= 1) {
      toLand[i] = INF;
      toWater[i] = 0;
    } else if (a <= 0) {
      toLand[i] = 0;
      toWater[i] = INF;
    } else {
      const dLand = Math.max(0, a - 0.5);
      const dWater = Math.max(0, 0.5 - a);
      toLand[i] = dLand * dLand;
      toWater[i] = dWater * dWater;
    }
  }
  squaredEdtInPlace(toLand, w, h);
  squaredEdtInPlace(toWater, w, h);
  for (let i = 0; i < size; i++) toLand[i] = Math.max(-1e6, Math.min(1e6, Math.sqrt(toLand[i]) - Math.sqrt(toWater[i])));
  return toLand;
}

function hash(x: number, y: number) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) & 0xffff) / 0x7fff - 1;
}

function valueNoise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function renderWater(req: WaterRequest): Uint8ClampedArray<ArrayBuffer> {
  const { mask, mw, mh, scale, cropX, cropY, outW, outH, pxRatio, noiseOffset: [noiseX, noiseY], params: P } = req;
  const sd = signedDistance(mask, mw, mh);
  const out = new Uint8ClampedArray(outW * outH * 4);

  const s0 = Math.max(0.5, P.spacing * pxRatio);
  const g = Math.max(1, P.growth);
  const lnG = Math.log(g);
  const halfW = (P.lineWidth * pxRatio) / 2;
  const subPixelFade = halfW < 0.5 ? halfW * 2 : 1;
  const shoreHalf = (P.shoreWidth * pxRatio) / 2;
  const jitterAmp = P.jitter * s0;
  const jScale = 1 / Math.max(1, P.jitterScale);
  const [pr, pg, pb] = P.paperColor;
  const [wr, wg, wb] = P.waterColor;
  const fo = P.fillOpacity;
  const br = pr + (wr - pr) * fo, bg = pg + (wg - pg) * fo, bb = pb + (wb - pb) * fo;
  const [lr, lg, lb] = P.lineColor;
  const ringPos = (k: number) => (g === 1 ? k * s0 : (s0 * (Math.pow(g, k) - 1)) / (g - 1));
  const wobble = (cx: number, cy: number) => jitterAmp * (valueNoise(cx * jScale, cy * jScale) + 0.5 * valueNoise(cx * jScale * 3.1 + 17, cy * jScale * 3.1 - 9));
  const ringInk = (d: number) => {
    if (d > 0) {
      const u = g === 1 ? d / s0 : Math.log(1 + (d * (g - 1)) / s0) / lnG;
      const k = Math.max(1, Math.round(u));
      if (k <= P.rings) {
        const fade = Math.pow(1 - (k - 1) / P.rings, P.falloff);
        const a = Math.max(0, Math.min(1, halfW + 0.5 - Math.abs(d - ringPos(k))));
        return a * fade * subPixelFade;
      }
    }
    return 0;
  };

  for (let y = 0; y < outH; y++) {
    const my = Math.max(0, Math.min(mh - 1.001, cropY + (y + 0.5) / scale - 0.5));
    const y0 = Math.floor(my), fy = my - y0;
    const r0 = y0 * mw, r1 = r0 + mw;
    const cy = y / pxRatio + noiseY;
    for (let x = 0; x < outW; x++) {
      const mx = Math.max(0, Math.min(mw - 1.001, cropX + (x + 0.5) / scale - 0.5));
      const x0 = Math.floor(mx), fx = mx - x0;
      const top = sd[r0 + x0] + (sd[r0 + x0 + 1] - sd[r0 + x0]) * fx;
      const bot = sd[r1 + x0] + (sd[r1 + x0 + 1] - sd[r1 + x0]) * fx;
      const dist = (top + (bot - top) * fy) * scale;

      if (dist < -shoreHalf - 1) continue;
      const cover = Math.max(0, Math.min(1, dist + 0.5));

      let ink = 0;
      if (P.drawLines) {
        ink = Math.max(0, Math.min(1, shoreHalf + 0.5 - Math.abs(dist)));
        if (cover > 0 && P.rings > 0) {
          const d = jitterAmp > 0 ? dist + wobble(x / pxRatio + noiseX, cy) : dist;
          ink = Math.max(ink, ringInk(d) * cover);
        }
        ink *= P.opacity;
      }

      const alpha = ink + cover * (1 - ink);
      if (alpha <= 0) continue;
      const i = (y * outW + x) * 4;
      out[i] = (lr * ink + br * cover * (1 - ink)) / alpha;
      out[i + 1] = (lg * ink + bg * cover * (1 - ink)) / alpha;
      out[i + 2] = (lb * ink + bb * cover * (1 - ink)) / alpha;
      out[i + 3] = alpha * 255;
    }
  }
  return out;
}

self.onmessage = (e: MessageEvent<WaterRequest>) => {
  const pixels = renderWater(e.data);
  self.postMessage({ id: e.data.id, pixels } satisfies WaterResponse, [pixels.buffer]);
};
