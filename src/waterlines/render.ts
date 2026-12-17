import * as maplibregl from 'maplibre-gl';
import type { Map as MLMap } from 'maplibre-gl';
import type { Settings } from '../settings';
import { rgb } from '../colors';
import { buildMaskStyle } from '../style/vintage';
import type { WaterParams, WaterRequest, WaterResponse } from './distance.worker';
import WaterWorker from './distance.worker?worker';

export type Corners = [[number, number], [number, number], [number, number], [number, number]];

const pending = new Map<number, (pixels: Uint8ClampedArray<ArrayBuffer>) => void>();
let worker: Worker | undefined;
let nextId = 1;

const maskPixelRatio = (s: Settings) => Math.min(1, s.previewQuality);

export function waterParams(s: Settings): WaterParams {
  const w = s.water;
  return {
    spacing: w.spacing,
    growth: w.growth,
    lineWidth: w.lineWidth,
    rings: Math.round(w.rings),
    falloff: w.falloff,
    opacity: w.opacity,
    shoreWidth: w.shoreWidth,
    jitter: w.jitter,
    jitterScale: w.jitterScale,
    fillOpacity: w.fillOpacity,
    paperColor: rgb(s.palette.paper),
    waterColor: rgb(s.palette.water),
    lineColor: rgb(s.palette.waterLines),
    drawLines: w.enabled,
  };
}

export function marginCss(s: Settings): number {
  const w = s.water;
  const g = Math.max(1, w.growth);
  const k = Math.round(w.rings);
  const reach = g === 1 ? k * w.spacing : (w.spacing * (Math.pow(g, k) - 1)) / (g - 1);
  return Math.min(600, Math.ceil(reach * (1 + w.jitter) + w.shoreWidth + 8));
}

export function waitIdle(map: MLMap): Promise<void> {
  return new Promise((resolve) => {
    map.once('idle', () => resolve());
    map.triggerRepaint();
  });
}

export function readMask(map: MLMap): { mask: Uint8Array; w: number; h: number } {
  const src = map.getCanvas();
  const w = src.width, h = src.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = rgba[i * 4];
  return { mask, w, h };
}

export function createMaskMap(container: HTMLElement, s: Settings, pixelRatio: number): MLMap {
  return new maplibregl.Map({
    container,
    style: buildMaskStyle(s),
    center: s.view.center,
    zoom: s.view.zoom,
    bearing: s.view.bearing,
    interactive: false,
    attributionControl: false,
    pixelRatio,
    maxCanvasSize: [16384, 16384],
    fadeDuration: 0,
    canvasContextAttributes: { preserveDrawingBuffer: true, antialias: false },
  });
}

export function offscreenHost(size?: { width: number; height: number }): HTMLDivElement {
  const el = document.createElement('div');
  const px = size && { width: `${size.width}px`, height: `${size.height}px` };
  Object.assign(el.style, { position: 'absolute', left: '-100000px', top: '0', ...px, visibility: 'hidden', pointerEvents: 'none' });
  return document.body.appendChild(el);
}

export function paintPixels(canvas: HTMLCanvasElement, pixels: Uint8ClampedArray<ArrayBuffer>, width: number, height: number) {
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.putImageData(new ImageData(pixels, width, height), 0, 0);
  return canvas;
}

function startWorker() {
  const w = new WaterWorker();
  w.onmessage = (e: MessageEvent<WaterResponse>) => {
    pending.get(e.data.id)?.(e.data.pixels);
    pending.delete(e.data.id);
  };
  return w;
}

export function engrave(req: Omit<WaterRequest, 'id'>): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const target = (worker ??= startWorker());
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, resolve);
    target.postMessage({ ...req, id }, [req.mask.buffer]);
  });
}

export function viewportCorners(map: MLMap, w: number, h: number): Corners {
  const corner = (x: number, y: number) => map.unproject([x, y]).toArray();
  return [corner(0, 0), corner(w, 0), corner(w, h), corner(0, h)];
}

export class WaterPreview {
  private maskHost = offscreenHost();
  private mask: MLMap;
  private canvas = document.createElement('canvas');
  private margin = 0;
  private generation = 0;
  private timer = 0;
  private lastUrl = '';

  constructor(
    private main: MLMap,
    private getSettings: () => Settings,
    private getFrameOrigin: () => [number, number],
    private onImage: (url: string, corners: Corners) => void,
  ) {
    this.sizeHost();
    const s = getSettings();
    this.mask = createMaskMap(this.maskHost, s, maskPixelRatio(s));
    this.syncCamera();

    main.on('move', () => this.syncCamera());
    main.on('moveend', () => this.schedule());
    main.on('resize', () => {
      this.resizeMask();
      this.schedule();
    });
    this.mask.once('load', () => this.schedule(0));
  }

  update(maskChanged: boolean) {
    const s = this.getSettings();
    if (marginCss(s) !== this.margin) this.resizeMask();
    if (maskChanged) this.mask.setStyle(buildMaskStyle(s));
    const ratio = maskPixelRatio(s);
    if (this.mask.getPixelRatio() !== ratio) this.mask.setPixelRatio(ratio);
    this.schedule();
  }

  private sizeHost() {
    this.margin = marginCss(this.getSettings());
    const c = this.main.getContainer();
    this.maskHost.style.width = `${c.clientWidth + 2 * this.margin}px`;
    this.maskHost.style.height = `${c.clientHeight + 2 * this.margin}px`;
  }

  private resizeMask() {
    this.sizeHost();
    this.mask.resize();
    this.syncCamera();
  }

  private syncCamera() {
    this.mask.jumpTo({
      center: this.main.getCenter(),
      zoom: this.main.getZoom(),
      bearing: this.main.getBearing(),
      pitch: this.main.getPitch(),
    });
  }

  private schedule(delay = 120) {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.render(), delay);
  }

  private async render() {
    const gen = ++this.generation;
    await waitIdle(this.mask);
    if (gen !== this.generation) return;

    const s = this.getSettings();
    if (s.mode === 'original') return;
    const { clientWidth: width, clientHeight: height } = this.main.getContainer();
    const dpr = s.previewQuality;
    const outW = Math.round(width * dpr);
    const outH = Math.round(height * dpr);
    const corners = viewportCorners(this.main, width, height);
    const { mask, w, h } = readMask(this.mask);
    const maskRatio = w / (width + 2 * this.margin);
    const [fx, fy] = this.getFrameOrigin();

    const pixels = await engrave({
      mask,
      mw: w,
      mh: h,
      scale: dpr / maskRatio,
      cropX: this.margin * maskRatio,
      cropY: this.margin * maskRatio,
      outW,
      outH,
      pxRatio: dpr,
      noiseOffset: [-fx, -fy],
      params: waterParams(s),
    });
    if (gen !== this.generation) return;

    paintPixels(this.canvas, pixels, outW, outH);
    const blob = await new Promise<Blob | null>((r) => this.canvas.toBlob(r, 'image/png'));
    if (!blob || gen !== this.generation) return;
    const url = URL.createObjectURL(blob);
    const old = this.lastUrl;
    this.lastUrl = url;
    this.onImage(url, corners);
    if (old) setTimeout(() => URL.revokeObjectURL(old), 5000);
  }
}
