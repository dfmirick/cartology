import * as maplibregl from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { exportPixels, posterSize, type ExportFormat, type Settings } from './settings';
import { drawLimits, placeOnly, projectLimits, traceLimits, type Ring } from './limits';
import { effective } from './colors';
import { buildStyle, EMPTY_FC, ORIGINAL_STYLE_URL } from './style/vintage';
import { attachPatterns } from './style/patterns';
import { registerTileProtocols } from './style/tiles';
import { createMaskMap, engrave, marginCss, offscreenHost, paintPixels, readMask, viewportCorners, waitIdle, waterParams } from './waterlines/render';
import { drawDecor, type PosterLayout, type Rect } from './poster';
import { drawGrain } from './paper';

export const FORMATS: Record<ExportFormat, { label: string; ext: string }> = {
  png: { label: 'PNG', ext: 'png' },
  jpeg: { label: 'JPEG', ext: 'jpg' },
  pdf: { label: 'PDF', ext: 'pdf' },
};

const MAX_MASK_PIXELS = 32e6;
const MAX_CANVAS_SIDE = 16384;

let cachedMaxCanvasDim = 0;

const cameraOf = (s: Settings) => ({ center: s.view.center, zoom: s.view.zoom, bearing: s.view.bearing });

export function maxCanvasDim(): number {
  if (cachedMaxCanvasDim) return cachedMaxCanvasDim;
  const gl = document.createElement('canvas').getContext('webgl2');
  const dims = gl?.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | undefined;
  cachedMaxCanvasDim = gl && dims ? Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), dims[0], dims[1], MAX_CANVAS_SIDE) : 4096;
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return cachedMaxCanvasDim;
}

export const overGpuLimit = (width: number, height: number, max: number) => `${width} × ${height} px is over this GPU’s ${max} px limit. Lower the size or DPI.`;

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function engraveWater(s: Settings, cssW: number, cssH: number, ratio: number, target: Rect, onProgress: (msg: string) => void) {
  onProgress('Rendering water mask…');
  const margin = marginCss(s);
  const mw = cssW + 2 * margin, mh = cssH + 2 * margin;
  const maskRatio = Math.max(1, Math.min(ratio, Math.sqrt(MAX_MASK_PIXELS / (mw * mh)), maxCanvasDim() / Math.max(mw, mh)));
  const maskHost = offscreenHost({ width: mw, height: mh });
  const maskMap = createMaskMap(maskHost, s, maskRatio);
  maskMap.jumpTo(cameraOf(s));
  await waitIdle(maskMap);
  const { mask, w, h } = readMask(maskMap);
  maskMap.remove();
  maskHost.remove();

  onProgress('Engraving water lines…');
  const k = w / mw;
  const pixels = await engrave({ mask, mw: w, mh: h, scale: ratio / k, cropX: margin * k, cropY: margin * k, outW: target.width, outH: target.height, pxRatio: ratio, noiseOffset: [0, 0], params: waterParams(s) });
  return paintPixels(document.createElement('canvas'), pixels, target.width, target.height);
}

function drawMapGrain(ctx: CanvasRenderingContext2D, area: Rect, limits: Ring[] | null, s: Settings, ratio: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.width, area.height);
  ctx.clip();
  if (limits) {
    ctx.beginPath();
    traceLimits(ctx, limits);
    ctx.clip('evenodd');
  }
  drawGrain(ctx, ctx.canvas.width, ctx.canvas.height, ratio, s);
  ctx.restore();
}

function encode(canvas: HTMLCanvasElement, format: ExportFormat): Promise<Blob> {
  const { label } = FORMATS[format];
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(`${label} encoding failed`))), format === 'png' ? 'image/png' : 'image/jpeg', 0.92),
  );
}

function jpegToPdf(jpeg: Uint8Array<ArrayBuffer>, pxW: number, pxH: number, ptW: number, ptH: number): Blob {
  const w = ptW.toFixed(2), h = ptH.toFixed(2);
  const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
  const enc = new TextEncoder();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const offsets: number[] = [];
  let size = 0;
  const put = (x: string | Uint8Array<ArrayBuffer>) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(b);
    size += b.length;
  };
  const obj = (n: number, body: string, stream?: Uint8Array<ArrayBuffer>) => {
    offsets[n] = size;
    put(`${n} 0 obj\n${body}\n`);
    if (stream) {
      put('stream\n');
      put(stream);
      put('\nendstream\n');
    }
    put('endobj\n');
  };
  put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>`);
  obj(4, `<< /Length ${draw.length} >>`, enc.encode(draw));
  obj(5, `<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  const xref = size;
  put(`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

export async function renderPoster(settings: Settings, layout: PosterLayout, onProgress: (msg: string) => void, labels: FeatureCollection = EMPTY_FC): Promise<Blob> {
  const s = effective(settings);
  registerTileProtocols();
  const original = s.mode === 'original';
  const { width: outW, height: outH } = exportPixels(s);
  const maxDim = maxCanvasDim();
  if (outW > maxDim || outH > maxDim) throw new Error(overGpuLimit(outW, outH, maxDim));
  const ratio = outW / layout.poster.width;
  const pxPerInch = layout.pxPerInch * ratio;
  const area = original ? layout.poster : layout.map;
  const mapArea: Rect = {
    x: Math.round((area.x - layout.poster.x) * ratio),
    y: Math.round((area.y - layout.poster.y) * ratio),
    width: Math.round(area.width * ratio),
    height: Math.round(area.height * ratio),
  };
  const cssW = area.width, cssH = mapArea.height / ratio;

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = s.palette.paper;
  ctx.fillRect(0, 0, outW, outH);

  const water = original ? null : await engraveWater(s, cssW, cssH, ratio, mapArea, onProgress);

  onProgress('Rendering map at print resolution…');
  const host = offscreenHost({ width: cssW, height: cssH });
  const map = new maplibregl.Map({
    container: host,
    style: original ? ORIGINAL_STYLE_URL : buildStyle(s, { labels: { mode: 'fitted', data: labels } }),
    ...cameraOf(s),
    interactive: false,
    attributionControl: false,
    pixelRatio: ratio,
    maxCanvasSize: [MAX_CANVAS_SIDE, MAX_CANVAS_SIDE],
    fadeDuration: 0,
    canvasContextAttributes: { preserveDrawingBuffer: true },
  });
  attachPatterns(map);
  await new Promise<void>((r) => map.once('load', () => r()));
  if (water) {
    map.addSource('waterlines', { type: 'canvas', canvas: water, coordinates: viewportCorners(map, cssW, cssH), animate: false });
    map.addLayer({ id: 'waterlines', type: 'raster', source: 'waterlines', paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, 'waterway');
  }
  await waitIdle(map);
  ctx.drawImage(map.getCanvas(), mapArea.x, mapArea.y, mapArea.width, mapArea.height);
  let limits: Ring[] | null = null;
  if (!original && placeOnly(s)) {
    const kx = mapArea.width / cssW, ky = mapArea.height / cssH;
    limits = projectLimits(s.target.limits, (at) => {
      const p = map.project(at);
      return [mapArea.x + p.x * kx, mapArea.y + p.y * ky];
    });
    drawLimits(ctx, limits, mapArea, s, { pt: pxPerInch / 72, css: ratio });
  }
  map.remove();
  host.remove();
  if (water) water.width = water.height = 0;

  onProgress('Finishing…');
  if (!original) {
    await drawDecor(ctx, s, { x: 0, y: 0, width: outW, height: outH }, mapArea, pxPerInch);
    drawMapGrain(ctx, mapArea, limits, s, ratio);
  }

  const format = s.export.format;
  onProgress(`Encoding ${FORMATS[format].label}…`);
  const blob = await encode(out, format);
  out.width = out.height = 0;
  if (format !== 'pdf') return blob;
  const unitPt = s.export.unit === 'in' ? 72 : 72 / 2.54;
  const size = posterSize(s);
  return jpegToPdf(new Uint8Array(await blob.arrayBuffer()), outW, outH, size.width * unitPt, size.height * unitPt);
}
