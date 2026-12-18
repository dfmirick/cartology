import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import type { FeatureCollection } from 'geojson';
import { TEMPLATES, applyTemplate, closestTemplate, startSettings, templateColours, templateDefaults } from './templates';
import { BUNDLED_FONTS, DETAILS, POI_GROUPS, TEXT_SIZE, THEMES, applyTheme, exportPixels, posterSize, hasSavedSettings, loadPresets, loadSettings, savePresets, saveSettings, withDefaults, type ExportFormat, type Mode, type PosterTextKey, type Settings } from './settings';
import { effective } from './colors';
import { buildStyle, EMPTY_FC, FORCE_PATHS, forced, forceDataZoom, forceFloor, unforcedZoom, ORIGINAL_STYLE_URL, type FloorPath, type ForcePath, type StyleExtras } from './style/vintage';
import { attachPatterns } from './style/patterns';
import { registerTileProtocols } from './style/tiles';
import { fitLabels } from './labels/fit';
import { WaterPreview } from './waterlines/render';
import { drawGrain } from './paper';
import { Panel, el, numberBox, row, selectBox, setPath, type ChangeKind, type Control, type ForceInfo, type Hint, type Section } from './ui';
import { drawLimits, fillFraction, limitsBounds, placeOnly, projectLimits } from './limits';
import { ICONS, icon } from './icons';
import { FORMATS, download, maxCanvasDim, overGpuLimit, renderPoster } from './export';
import { createSearch, placeZoom } from './search';
import { START_PLACE } from './start-place';
import { posterLayout, drawDecor, currentMonthYear, DEFAULT_ATTRIBUTION, type Rect } from './poster';
import { createFontPicker } from './fontpicker';
import { families, loadFonts, parseFace, setFaces } from './fonts';

const firstVisit = !hasSavedSettings();
let settings: Settings = loadSettings(startSettings());
if (!TEMPLATES[settings.template]) settings.template = closestTemplate(settings);
const effectiveSettings = () => effective(settings);

const stage = document.getElementById('stage')!;
const paper = document.getElementById('paper')!;
const grainCanvas = document.getElementById('grain') as HTMLCanvasElement;
const frameEl = document.getElementById('frame')!;
const decorCanvas = document.getElementById('decor') as HTMLCanvasElement;
const limitsCanvas = document.getElementById('limits') as HTMLCanvasElement;
const panelEl = document.getElementById('panel')!;
const panelTop = document.getElementById('panel-top')!;
const templatesEl = document.getElementById('templates')!;
const panelScroll = document.getElementById('panel-scroll')!;
const panelBody = document.getElementById('panel-body')!;
const panelFoot = document.getElementById('panel-foot')!;
const showBtn = document.getElementById('show-panel')!;
const rootCss = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name);

let fonts = [...BUNDLED_FONTS];
try {
  const added: string[] = await (await fetch(`${import.meta.env.BASE_URL}fonts/fonts.json`)).json();
  fonts = [...new Set([...fonts, ...added])];
} catch {}
await loadFonts(fonts);
setFaces(fonts);

let fittedLabels: FeatureCollection = EMPTY_FC;
let waterImage: StyleExtras['water'];

const currentStyle = () => (settings.mode === 'original' ? ORIGINAL_STYLE_URL : buildStyle(effectiveSettings(), { labels: { mode: 'ghost', data: fittedLabels }, water: waterImage }));

maplibregl.setWorkerUrl(maplibreWorkerUrl);
registerTileProtocols();
const map = new maplibregl.Map({
  container: 'map',
  style: currentStyle(),
  center: settings.view.center,
  zoom: settings.view.zoom,
  bearing: settings.view.bearing,
  attributionControl: { compact: true },
  pixelRatio: settings.previewQuality,
  maxCanvasSize: [16384, 16384],
  fadeDuration: 0,
});
attachPatterns(map);
if (import.meta.env.DEV) Object.assign(window, { __map: map });
map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'top-right');
map.addControl(locateControl(), 'top-right');
setUpAttributionFold();
addGitHubLink();
map.touchPitch.disable();
map.dragRotate.disable();

function locateControl(): maplibregl.IControl {
  const box = document.createElement('div');
  box.className = 'maplibregl-ctrl maplibregl-ctrl-group locate-ctrl';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'maplibregl-ctrl-locate';
  button.title = 'Go to my location';
  button.setAttribute('aria-label', 'Go to my location');
  button.innerHTML = '<span class="maplibregl-ctrl-icon" aria-hidden="true"></span>';
  box.append(button);
  if (!('geolocation' in navigator)) button.disabled = true;
  button.addEventListener('click', () => {
    button.classList.add('locating');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        button.classList.remove('locating');
        flyToFrame([coords.longitude, coords.latitude], Math.max(map.getZoom(), 14));
      },
      (err) => {
        button.classList.remove('locating');
        button.title = err.code === err.PERMISSION_DENIED ? 'Location access is blocked' : 'Could not find your location';
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  });
  return { onAdd: () => box, onRemove: () => box.remove() };
}

function flyToFrame(center: [number, number], zoom: number) {
  const [cx, cy] = centreOf(frameRect());
  const offset: [number, number] = [cx - stage.clientWidth / 2, cy - stage.clientHeight / 2];
  map.flyTo({ center, zoom, offset, bearing: map.getBearing(), duration: FLIGHT_MS });
}

/**
 * A GitHub button joined to the right of the info (credits) button. The credits control is a
 * <details>, which hides anything but its summary while shut, so the link sits beside it in the
 * corner and the CSS widens the credits tile to hold it.
 */
function addGitHubLink() {
  const GITHUB_URL = 'https://github.com/dfmirick/cartology';
  const GITHUB_MARK = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>';
  const corner = map.getContainer().querySelector('.maplibregl-ctrl-bottom-right');
  if (!corner) return;
  const link = el('a', { class: 'github-link', href: GITHUB_URL, target: '_blank', rel: 'noopener', title: 'Cartology on GitHub', 'aria-label': 'Cartology on GitHub' });
  link.innerHTML = GITHUB_MARK;
  corner.append(link);
}

function setUpAttributionFold() {
  const attribution = map.getContainer().querySelector<HTMLDetailsElement>('.maplibregl-ctrl-attrib');
  if (!attribution) return;
  const openClass = 'maplibregl-compact-show';
  const closeOnFirstOpen = new MutationObserver(() => {
    if (!attribution.classList.contains(openClass)) return;
    attribution.classList.remove(openClass);
    closeOnFirstOpen.disconnect();
  });
  closeOnFirstOpen.observe(attribution, { attributes: true, attributeFilter: ['class'] });
  const credit = attribution.querySelector<HTMLElement>('.maplibregl-ctrl-attrib-inner')!;
  const timing = { duration: parseFloat(rootCss('--fold')) * 1000, easing: rootCss('--move-ease').trim(), fill: 'forwards' as const };
  const size = () => [`${attribution.offsetWidth}px`, `${attribution.offsetHeight}px`];
  const setOpen = (open: boolean) => {
    attribution.classList.toggle(openClass, open);
    attribution.open = open;
    return size();
  };
  let folding: Animation[] = [];
  attribution.addEventListener('click', (e) => {
    if (!(e.target as Element).closest('.maplibregl-ctrl-attrib-button') || !attribution.classList.contains('maplibregl-compact')) return;
    e.preventDefault();
    e.stopPropagation();
    const opening = !attribution.classList.contains(openClass);
    const from = size();
    const fromOpacity = attribution.classList.contains('folding') ? getComputedStyle(credit).opacity : opening ? '0' : '1';
    folding.forEach((a) => a.cancel());
    attribution.classList.remove('folding');
    credit.style.width = '';
    const shutSize = setOpen(false);
    const openSize = setOpen(true);
    const to = opening ? openSize : shutSize;
    const unroundedWidth = credit.getBoundingClientRect().width;
    credit.style.width = `${unroundedWidth}px`;
    attribution.classList.add('folding');
    const box = attribution.animate({ width: [from[0], to[0]], height: [from[1], to[1]] }, timing);
    folding = [box, credit.animate({ opacity: [fromOpacity, opening ? '1' : '0'] }, timing)];
    box.onfinish = () => {
      if (folding[0] !== box) return;
      attribution.classList.remove('folding');
      credit.style.width = '';
      if (!opening) setOpen(false);
      folding.forEach((a) => a.cancel());
      folding = [];
    };
  }, true);
}

const GAP = parseFloat(rootCss('--gap'));
const DEFAULT_PANEL_W = parseFloat(rootCss('--panel-w'));
const MIN_ROOM_BESIDE_PANEL = 320;
let panelEdge = GAP + DEFAULT_PANEL_W;
const panelInset = () => (stage.clientWidth - panelEdge < MIN_ROOM_BESIDE_PANEL ? 0 : panelEdge);
const posterNow = () => {
  const inset = panelInset();
  const l = posterLayout(settings, stage.clientWidth - inset, stage.clientHeight);
  return { ...l, map: { ...l.map, x: l.map.x + inset }, poster: { ...l.poster, x: l.poster.x + inset } };
};
const frameRect = () => posterNow().map;
const centreOf = (r: Rect): [number, number] => [r.x + r.width / 2, r.y + r.height / 2];
const scaleRect = (r: Rect, q: number): Rect => ({ x: r.x * q, y: r.y * q, width: r.width * q, height: r.height * q });

function sizeCanvas(canvas: HTMLCanvasElement, w: number, h: number, q: number) {
  canvas.width = Math.round(w * q);
  canvas.height = Math.round(h * q);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
}

function layoutFrame() {
  const layout = posterNow();
  const f = settings.mode === 'preview' ? layout.poster : layout.map;
  Object.assign(frameEl.style, {
    left: `${f.x}px`,
    top: `${f.y}px`,
    width: `${f.width}px`,
    height: `${f.height}px`,
  });
}

function drawPreviewGrain() {
  const original = settings.mode === 'original';
  grainCanvas.style.display = original ? 'none' : '';
  if (original) return;
  const q = settings.previewQuality;
  const w = stage.clientWidth, h = stage.clientHeight;
  sizeCanvas(grainCanvas, w, h, q);
  const ctx = grainCanvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, grainCanvas.width, grainCanvas.height);
  const { poster, map: m } = posterNow();
  drawGrain(ctx, grainCanvas.width, grainCanvas.height, q, settings, [-poster.x, -poster.y]);
  grainCanvas.style.clipPath = settings.mode === 'preview' ? `inset(${m.y}px ${w - m.x - m.width}px ${h - m.y - m.height}px ${m.x}px)` : '';
}

let decorGeneration = 0;
async function drawPreviewDecor() {
  const generation = ++decorGeneration;
  const q = settings.previewQuality;
  const w = stage.clientWidth, h = stage.clientHeight;
  const c = document.createElement('canvas');
  c.width = Math.round(w * q);
  c.height = Math.round(h * q);
  if (settings.mode === 'preview') {
    const layout = posterNow();
    await drawDecor(c.getContext('2d')!, effectiveSettings(), scaleRect(layout.poster, q), scaleRect(layout.map, q), layout.pxPerInch * q);
  }
  if (generation !== decorGeneration) return;
  sizeCanvas(decorCanvas, w, h, q);
  decorCanvas.getContext('2d')!.drawImage(c, 0, 0);
}

let appliedLook = effectiveSettings();
function drawPreviewLimits() {
  const on = settings.mode === 'preview' && placeOnly(settings);
  limitsCanvas.style.display = on ? '' : 'none';
  if (!on) return;
  const q = settings.previewQuality;
  const w = Math.round(stage.clientWidth * q), h = Math.round(stage.clientHeight * q);
  if (limitsCanvas.width !== w || limitsCanvas.height !== h) sizeCanvas(limitsCanvas, stage.clientWidth, stage.clientHeight, q);
  const ctx = limitsCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  const { map: m, pxPerInch } = posterNow();
  const rings = projectLimits(settings.target.limits, (at) => {
    const p = map.project(at);
    return [p.x * q, p.y * q];
  });
  drawLimits(ctx, rings, scaleRect(m, q), appliedLook, { pt: (pxPerInch * q) / 72, css: q });
}

const FLIGHT_MS = 1400;
const REFITS_PLACE = /^(export\.(width|height|rotate)|poster\.margins\.|target\.(placeOnly|fitPadding)$)/;

function fitPlace(animate = false) {
  if (!placeOnly(settings)) return false;
  const f = frameRect();
  const k = settings.target.fitPadding / 100;
  const px = f.width * k, py = f.height * k;
  const padding = { top: f.y + py, left: f.x + px, bottom: stage.clientHeight - f.y - f.height + py, right: stage.clientWidth - f.x - f.width + px };
  const cam = map.cameraForBounds(limitsBounds(settings.target.limits), { padding, bearing: 0 });
  if (!cam) return false;
  if (animate) map.flyTo({ ...cam, duration: FLIGHT_MS });
  else map.jumpTo(cam);
  return true;
}

function showTarget(zoom?: number, animate = true) {
  const t = settings.target;
  if (!t.at) return;
  const f = frameRect();
  const [cx, cy] = centreOf(f);
  const fx = cx - stage.clientWidth / 2, fy = cy - stage.clientHeight / 2;
  const offset: [number, number] = t.offset ? [fx + (t.right / 100) * (f.width / 2), fy + (-t.up / 100) * (f.height / 2)] : [fx, fy];
  if (zoom === undefined) map.easeTo({ center: t.at, offset, duration: 0 });
  else map.flyTo({ center: t.at, zoom, offset, bearing: map.getBearing(), duration: animate ? FLIGHT_MS : 0 });
}

function syncWater() {
  if (!waterImage || settings.mode === 'original' || !map.getLayer('waterway')) return;
  const source = map.getSource<maplibregl.ImageSource>('waterlines');
  if (source) source.updateImage(waterImage);
  else {
    map.addSource('waterlines', { type: 'image', ...waterImage });
    map.addLayer({ id: 'waterlines', type: 'raster', source: 'waterlines', paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, 'waterway');
  }
}

let labelFitPending = false;
function requestLabelFit() {
  labelFitPending = true;
  map.triggerRepaint();
}
async function fitPendingLabels() {
  if (!labelFitPending || settings.mode === 'original') return;
  labelFitPending = false;
  const preview = settings.mode === 'preview';
  const area = preview ? frameRect() : { x: 0, y: 0, width: stage.clientWidth, height: stage.clientHeight };
  fittedLabels = await fitLabels(map, area, effectiveSettings(), preview);
  map.getSource<maplibregl.GeoJSONSource>('fitted')?.setData(fittedLabels);
}

function relayout() {
  map.resize();
  layoutFrame();
  drawPreviewGrain();
  drawPreviewDecor();
  requestLabelFit();
}

map.on('render', drawPreviewLimits);
map.on('style.load', syncWater);
const water = new WaterPreview(
  map,
  effectiveSettings,
  () => {
    const f = frameRect();
    return [f.x, f.y];
  },
  (url, coordinates) => {
    waterImage = { url, coordinates };
    syncWater();
  },
);
map.on('idle', fitPendingLabels);
map.on('zoomend', () => {
  if (enforceForceFloors()) apply('style');
  panel.refresh();
});
map.on('moveend', () => {
  const c = map.getCenter();
  settings.view = { center: [+c.lng.toFixed(5), +c.lat.toFixed(5)], zoom: +map.getZoom().toFixed(3), bearing: map.getBearing() };
  persist();
  requestLabelFit();
});
new ResizeObserver(relayout).observe(stage);

let saveTimer = 0;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => saveSettings(settings), 300);
}

let styleFrame = 0;
function applyStyle(full = false) {
  cancelAnimationFrame(styleFrame);
  styleFrame = requestAnimationFrame(() => {
    if (settings.mode === 'original' && !full) return;
    map.setStyle(currentStyle(), { diff: !full });
  });
}

type ApplyKind = ChangeKind | 'all' | 'init';
function apply(kind: ApplyKind) {
  const is = (...kinds: ApplyKind[]) => kinds.includes(kind);
  if (is('style', 'all', 'init')) enforceForceFloors();
  for (const sync of searchedSyncs) sync();
  if (is('palette', 'all', 'init')) paper.style.background = effectiveSettings().palette.paper;
  if (is('style', 'palette')) applyStyle();
  if (is('mode', 'quality', 'all')) {
    if (map.getPixelRatio() !== settings.previewQuality) map.setPixelRatio(settings.previewQuality);
    applyStyle(true);
  }
  if (is('mode', 'quality', 'all', 'init')) syncModeUI();
  if (is('target')) showTarget();
  if (is('mask', 'all')) water.update(true);
  else if (is('water', 'palette', 'mode', 'quality', 'frame')) water.update(false);
  if (is('grain', 'frame', 'mode', 'quality', 'all', 'init')) drawPreviewGrain();
  if (is('frame', 'mode', 'all', 'init')) {
    layoutFrame();
    updateExportInfo();
  }
  if (!is('water', 'mask', 'grain', 'none')) drawPreviewDecor();
  if (is('style', 'palette', 'mode', 'quality', 'frame', 'all')) requestLabelFit();
  appliedLook = effectiveSettings();
  drawPreviewLimits();
  if (kind !== 'init') persist();
}

function setSettings(next: Partial<Settings>) {
  uploadedTemplate = '';
  const known = !!TEMPLATES[next.template ?? ''];
  settings = withDefaults(next);
  if (!known) settings.template = closestTemplate(settings);
  panel.refresh();
  syncTemplates();
  map.jumpTo({ center: settings.view.center, zoom: settings.view.zoom, bearing: settings.view.bearing });
  apply('all');
}

const PANEL_MIN = 240;
const PANEL_MAX = 560;
const LEGACY_PANEL_WIDTH_KEY = 'map-art:panel-width';
const panelMax = () => Math.max(PANEL_MIN, Math.min(PANEL_MAX, window.innerWidth / 2));
const panelWidth = () => panelEdge - GAP;
const panelResize = el('div', { class: 'panel-resize', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Panel width', tabindex: '0', title: 'Drag to resize. Double-click for the default width.' });
let relayoutQueued = false;
let appliedInset: number | null = null;
function setPanelWidth(w: number) {
  const width = Math.round(Math.min(panelMax(), Math.max(PANEL_MIN, w)));
  document.documentElement.style.setProperty('--panel-w', `${width}px`);
  panelEdge = GAP + width;
  panelResize.setAttribute('aria-valuenow', String(width));
  panelResize.setAttribute('aria-valuemin', String(PANEL_MIN));
  panelResize.setAttribute('aria-valuemax', String(Math.round(panelMax())));
  if (relayoutQueued) return;
  relayoutQueued = true;
  requestAnimationFrame(() => {
    relayoutQueued = false;
    relayout();
    const inset = panelInset();
    if (appliedInset !== null && inset !== appliedInset) map.panBy([(appliedInset - inset) / 2, 0], { animate: false });
    appliedInset = inset;
  });
}
panelEl.append(panelResize);
localStorage.removeItem(LEGACY_PANEL_WIDTH_KEY);
setPanelWidth(DEFAULT_PANEL_W);
panelResize.onpointerdown = (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  panelResize.setPointerCapture(e.pointerId);
  document.body.classList.add('resizing-panel');
  const grabOffset = e.clientX - panelEdge;
  panelResize.onpointermove = (m) => setPanelWidth(m.clientX - grabOffset - GAP);
  panelResize.onpointerup = panelResize.onpointercancel = () => {
    panelResize.onpointermove = panelResize.onpointerup = panelResize.onpointercancel = null;
    document.body.classList.remove('resizing-panel');
  };
};
panelResize.ondblclick = () => setPanelWidth(DEFAULT_PANEL_W);
panelResize.onkeydown = (e) => {
  const step = e.shiftKey ? 40 : 10;
  const w = panelWidth();
  if (e.key === 'ArrowLeft') setPanelWidth(w - step);
  else if (e.key === 'ArrowRight') setPanelWidth(w + step);
  else if (e.key === 'Home') setPanelWidth(PANEL_MIN);
  else if (e.key === 'End') setPanelWidth(panelMax());
  else return;
  e.preventDefault();
};
window.addEventListener('resize', () => setPanelWidth(panelWidth()));

const OVERLAY_SCROLLBAR_FADE_MS = 1000;
let panelScrolling = false;
let panelScrollTimer = 0;
const syncScrollbarShown = () => {
  const gutter = panelScroll.offsetWidth - panelScroll.clientWidth;
  panelScroll.style.setProperty('--gutter', `${gutter}px`);
  panelResize.classList.toggle('scrollbar-shown', panelScrolling || (gutter > 0 && panelScroll.scrollHeight > panelScroll.clientHeight));
};
panelScroll.addEventListener('scroll', () => {
  panelScrolling = true;
  clearTimeout(panelScrollTimer);
  panelScrollTimer = window.setTimeout(() => {
    panelScrolling = false;
    syncScrollbarShown();
  }, OVERLAY_SCROLLBAR_FADE_MS);
  syncScrollbarShown();
}, { passive: true });
const scrollObserver = new ResizeObserver(syncScrollbarShown);
for (const box of [panelScroll, ...panelScroll.children]) scrollObserver.observe(box);
syncScrollbarShown();

const hideBtn = el('button', { type: 'button', class: 'hide-panel', 'aria-label': 'Hide panel', title: 'Hide panel' }, icon(ICONS.map, 16));
showBtn.append(icon(ICONS.map, 16));
let hoverHeld: HTMLElement | null = null;
function releaseHover(e?: PointerEvent) {
  if (!hoverHeld) return;
  if (e) {
    const r = hoverHeld.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom) return;
  }
  hoverHeld.classList.remove('held');
  hoverHeld = null;
  document.removeEventListener('pointermove', releaseHover);
}
function setCollapsed(collapsed: boolean) {
  const from = collapsed ? hideBtn : showBtn, to = collapsed ? showBtn : hideBtn;
  const hovered = from.matches(':hover') || from === hoverHeld;
  releaseHover();
  if (hovered) {
    hoverHeld = to;
    to.classList.add('held');
    document.addEventListener('pointermove', releaseHover);
  }
  document.body.classList.add('panel-folding');
  document.body.classList.toggle('collapsed', collapsed);
  showBtn.inert = !collapsed;
  if (!collapsed) {
    panelEl.inert = false;
    hideBtn.focus();
  }
}
panelEl.addEventListener('transitionend', (e) => {
  if (e.target !== panelEl || e.propertyName !== 'width') return;
  document.body.classList.remove('panel-folding');
  if (!document.body.classList.contains('collapsed')) return;
  panelEl.inert = true;
  showBtn.focus();
});
showBtn.inert = true;
hideBtn.onclick = () => setCollapsed(true);
showBtn.onclick = () => setCollapsed(false);

const search = createSearch(map, frameRect, stage, (name, at, zoom, limits) => {
  settings.labels.searchedName = name;
  settings.target.at = at;
  settings.target.limits = limits;
  if (!fitPlace(true)) showTarget(zoom);
  panel.refresh();
  apply('style');
}, firstVisit ? START_PLACE.query : '');

const MODES: [Mode, string, string][] = [
  ['original', 'Original', 'OpenFreeMap’s standard style, without any of the settings below'],
  ['vintage', 'Styled', 'Your style on the full live map'],
  ['preview', 'Preview', 'Exactly what will be exported. Only the poster, with labels fitted inside the frame.'],
];
const modeButtons = MODES.map(([mode, label, title]) => {
  const b = el('button', { type: 'button', title, 'aria-pressed': 'false' }, label);
  b.onclick = () => {
    if (settings.mode === mode) return;
    settings.mode = mode;
    apply('mode');
  };
  return b;
});
panelTop.append(el('div', { class: 'top-row' }, hideBtn, el('div', { class: 'searchbox' }, search)), el('div', { class: 'segmented', role: 'group', 'aria-label': 'View mode' }, ...modeButtons));

function syncModeUI() {
  modeButtons.forEach((b, i) => {
    const on = MODES[i][0] === settings.mode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  const original = settings.mode === 'original';
  document.body.classList.toggle('original', original);
  panelScroll.inert = original;
  panelFoot.inert = original;
  document.body.classList.toggle('preview', settings.mode === 'preview');
  updateExportInfo();
}

const TEMPLATE_NAMES = Object.keys(TEMPLATES);
const templateButtons = TEMPLATE_NAMES.map((name) => {
  const c = templateColours(name);
  const b = el(
    'button',
    { type: 'button', class: 'tpl', title: TEMPLATES[name].description, 'aria-pressed': 'false' },
    el('span', { class: 'tpl-swatch', style: `background:linear-gradient(135deg, ${c.paper} 0 55%, ${c.water} 55% 100%);box-shadow:inset 0 0 0 1px ${c.ink}` }),
    el('span', { class: 'tpl-name' }, name),
  );
  b.onclick = () => {
    if (settings.template !== name) setSettings(applyTemplate(settings, name));
  };
  return b;
});
let uploadedTemplate = '';
const uploadButton = el(
  'button',
  { type: 'button', class: 'tpl tpl-upload', title: 'Upload a custom template (JSON)', 'aria-label': 'Upload a custom template', 'aria-pressed': 'false' },
  icon(ICONS.upload, 16),
);
uploadButton.onclick = () => importInput.click();
templatesEl.append(el('h2', { class: 'panel-group' }, 'Template'), el('div', { class: 'tpl-grid' }, ...templateButtons, uploadButton));
const syncTemplates = () => {
  templateButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(!uploadedTemplate && TEMPLATE_NAMES[i] === settings.template)));
  uploadButton.setAttribute('aria-pressed', String(!!uploadedTemplate));
  uploadButton.title = uploadedTemplate ? `Custom template “${uploadedTemplate}”. Click to upload another (JSON)` : 'Upload a custom template (JSON)';
};

type MenuItem = { label: string; checked?: boolean; disabled?: boolean; run: () => void } | 'sep';

let closeOpenMenu: (() => void) | null = null;
document.addEventListener('pointerdown', (e) => closeOpenMenu && !(e.target as Element).closest('.split') && closeOpenMenu());

function split(label: string, primary: boolean, caretLabel: string, items: () => MenuItem[]) {
  const main = el('button', { type: 'button', class: 'split-main' }, label);
  const caret = el('button', { type: 'button', class: 'split-caret', 'aria-label': caretLabel, title: caretLabel, 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, icon(ICONS.menuUp));
  const list = el('div', { class: 'menu', role: 'menu' });
  const wrap = el('div', { class: primary ? 'split primary' : 'split' }, main, caret, list);
  let isOpen = false;
  const close = (focus = false) => {
    isOpen = false;
    list.classList.remove('open');
    caret.setAttribute('aria-expanded', 'false');
    closeOpenMenu = null;
    if (focus) caret.focus();
  };
  const entry = (item: MenuItem) => {
    if (item === 'sep') return el('div', { class: 'menu-sep', role: 'separator' });
    const radio = item.checked !== undefined;
    const b = el('button', { type: 'button', role: radio ? 'menuitemradio' : 'menuitem', class: 'menu-item', 'aria-checked': radio ? String(item.checked) : undefined }, el('span', {}, item.label), el('span', { class: 'menu-tick' }, ...(item.checked ? [icon(ICONS.check)] : [])));
    b.disabled = !!item.disabled;
    b.onclick = () => {
      close(true);
      item.run();
    };
    return b;
  };
  caret.onclick = () => {
    if (isOpen) return close();
    closeOpenMenu?.();
    list.replaceChildren(...items().map(entry));
    isOpen = true;
    list.classList.add('open');
    caret.setAttribute('aria-expanded', 'true');
    closeOpenMenu = () => close();
    list.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  };
  list.onkeydown = (e) => {
    const buttons = [...list.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') close(true);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      buttons[(i + (e.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length]?.focus();
    }
  };
  return { wrap, main };
}

const footStatus = el('div', { class: 'foot-status', role: 'status' });
let statusMessage = '';
let sizeWarning = '';
function showStatus() {
  footStatus.replaceChildren(...(sizeWarning ? [el('span', { class: 'warn' }, sizeWarning)] : []), ...(statusMessage ? [el('span', {}, statusMessage)] : []));
  footStatus.hidden = !sizeWarning && !statusMessage;
}
function say(message: string) {
  statusMessage = message;
  showStatus();
}

const PRESET_KEY = 'map-art:preset';
let presetName = localStorage.getItem(PRESET_KEY) ?? '';
const presetExists = () => !!presetName && !!loadPresets()[presetName];
function setPreset(name: string) {
  presetName = name;
  localStorage.setItem(PRESET_KEY, name);
  syncSave();
}
function savePreset(name: string) {
  const presets = loadPresets();
  presets[name] = structuredClone(settings);
  if (!savePresets(presets)) return say(`Couldn’t save “${name}”. Browser storage is full or unavailable.`);
  setPreset(name);
  say(`Saved “${name}”`);
}
function saveAs() {
  const name = prompt('Preset name', presetName || 'My map')?.trim();
  if (name) savePreset(name);
}
function deletePreset() {
  if (!confirm(`Delete preset “${presetName}”?`)) return;
  const presets = loadPresets();
  delete presets[presetName];
  savePresets(presets);
  setPreset('');
}

const importInput = el('input', { type: 'file', accept: '.json,application/json', hidden: '' });
importInput.onchange = async () => {
  const file = importInput.files?.[0];
  if (!file) return;
  try {
    setSettings(JSON.parse(await file.text()));
    uploadedTemplate = file.name.replace(/\.json$/i, '').replace(/^map-preset-/, '');
    syncTemplates();
    say(`Imported “${file.name}”`);
  } catch {
    alert('Could not read that preset file.');
  }
  importInput.value = '';
};
const saveSplit = split('Save', false, 'More save options', () => {
  const names = Object.keys(loadPresets()).sort();
  return [
    { label: 'Save as new preset…', run: saveAs },
    ...(names.length ? ['sep' as const, ...names.map((n): MenuItem => ({ label: `Load “${n}”`, checked: n === presetName, run: () => (setSettings(loadPresets()[n]), setPreset(n)) }))] : []),
    'sep',
    { label: 'Download JSON', run: () => download(new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' }), 'map-preset.json') },
    'sep',
    { label: presetName ? `Delete “${presetName}”…` : 'Delete preset…', disabled: !presetName, run: deletePreset },
    { label: 'Reset all settings…', run: () => confirm(`Reset all settings to the ${settings.template} template?`) && setSettings({ ...structuredClone(templateDefaults(settings.template)), view: settings.view }) },
  ];
});
saveSplit.main.onclick = () => (presetExists() ? savePreset(presetName) : saveAs());
function syncSave() {
  saveSplit.main.title = presetExists() ? `Save to “${presetName}”` : 'Save as a new preset';
}
syncSave();
const importBtn = el('button', { type: 'button', class: 'foot-btn', title: 'Import a preset (JSON)', 'aria-label': 'Import a preset' }, icon(ICONS.upload, 18));
importBtn.onclick = () => importInput.click();

const exportSplit = split('Export', true, 'Export format', () =>
  (Object.keys(FORMATS) as ExportFormat[]).map((format) => ({
    label: FORMATS[format].label,
    checked: settings.export.format === format,
    run: () => {
      settings.export.format = format;
      persist();
      updateExportInfo();
    },
  })),
);
const maxDim = maxCanvasDim();
let exporting = false;
function updateExportInfo() {
  const { width, height } = exportPixels(settings);
  const over = width > maxDim || height > maxDim;
  exportSplit.main.title = `Export as ${FORMATS[settings.export.format].label}`;
  exportSplit.main.disabled = over || exporting;
  sizeWarning = over ? overGpuLimit(width, height, maxDim) : '';
  showStatus();
}
exportSplit.main.onclick = async () => {
  exporting = true;
  updateExportInfo();
  const started = performance.now();
  try {
    const s = structuredClone(settings);
    const original = s.mode === 'original';
    const layout = posterNow();
    const c = map.unproject(centreOf(original ? layout.poster : layout.map));
    const { width, height } = exportPixels(s);
    const print = { ...s.export, ...posterSize(s) };
    const filename = `map-${print.width}x${print.height}${print.unit}-${print.dpi}dpi-${width}x${height}.${FORMATS[print.format].ext}`;
    const labels = original ? undefined : await fitLabels(map, layout.map, effective(s));
    const blob = await renderPoster({ ...s, view: { ...s.view, center: [c.lng, c.lat] } }, layout, say, labels);
    download(blob, filename);
    statusMessage = `Done in ${((performance.now() - started) / 1000).toFixed(1)} s (${(blob.size / 1e6).toFixed(1)} MB)`;
  } catch (err) {
    console.error(err);
    statusMessage = `Export failed. ${(err as Error).message}`;
  } finally {
    exporting = false;
    updateExportInfo();
  }
};

panelFoot.append(footStatus, el('div', { class: 'foot-buttons' }, importBtn, saveSplit.wrap, exportSplit.wrap), importInput);

function themeControl(): HTMLElement {
  const [first, ...rest] = Object.keys(THEMES);
  const names = [first, ...rest.sort((a, b) => a.localeCompare(b))];
  const select = el('select', { 'aria-label': 'Theme' }, el('option', { value: '' }, 'Choose…'), ...names.map((k) => el('option', { value: k }, k)));
  select.onchange = () => {
    if (!select.value) return;
    settings = applyTheme(settings, THEMES[select.value]);
    select.value = '';
    panel.refresh();
    apply('palette');
  };
  return row('Theme', null, selectBox(select));
}

function zoomControl(): HTMLElement {
  const zoomAroundFrame = (zoom: number) => map.easeTo({ zoom, around: map.unproject(centreOf(frameRect())), duration: 0 });
  const { box, sync } = numberBox({ label: 'Map zoom', step: 0.1, places: 2, min: 0, max: 22, read: () => map.getZoom(), write: zoomAroundFrame });
  map.on('zoom', sync);
  return row('Map zoom', null, box);
}

const searchedSyncs: (() => void)[] = [];
function searchedInfo(): HTMLElement {
  const text = el('span');
  const clear = el('button', { type: 'button', class: 'link' }, 'Clear');
  clear.onclick = () => {
    settings.labels.searchedName = '';
    panel.refresh();
    apply('style');
  };
  const sync = () => {
    text.textContent = settings.labels.searchedName ? `“${settings.labels.searchedName}”` : 'Search for a place to enlarge its label.';
    clear.hidden = !settings.labels.searchedName;
  };
  searchedSyncs.push(sync);
  sync();
  return el('div', { class: 'searched-info' }, text, clear);
}

const POSTER_TEXTS: [PosterTextKey, string][] = [['title', 'Title'], ['subtitle', 'Subtitle'], ['credits', 'Credits'], ['date', 'Date']];
const LABEL_CLASSES: [key: string, label: string, force: boolean][] = [
  ['capital', 'Capitals', false],
  ['city', 'Cities', true],
  ['town', 'Towns', true],
  ['village', 'Villages', true],
  ['suburb', 'Neighbourhoods', true],
  ['island', 'Islands', true],
  ['peak', 'Hills', true],
  ['water', 'Water bodies', true],
  ['street', 'Streets', true],
  ['poi', 'Places of interest', true],
];
const posterFontTargets = [{ label: 'Default', path: 'poster.style.font' }, ...POSTER_TEXTS.map(([k, label]) => ({ label, path: `poster.${k}.font` }))];
const labelFontTargets = [{ label: 'Default', path: 'labels.style.font' }, ...LABEL_CLASSES.map(([k, label]) => ({ label, path: `labels.${k}.font` }))];

const addFont = (targets: { label: string; path: string }[]): Control => ({
  type: 'group',
  label: 'Add a font',
  controls: [
    {
      type: 'custom',
      render: () =>
        createFontPicker({
          targets,
          onAdded: async (name, list) => {
            await loadFonts([name]);
            fonts = [...new Set([...fonts, ...list])];
            setFaces(fonts);
            panel.refresh();
          },
          onAssign: (path, name) => {
            setPath(settings, path, parseFace(name).family);
            panel.refresh();
            apply(path.startsWith('poster.') ? 'frame' : 'style');
          },
        }),
    },
  ],
});

const textDefault: Control = {
  type: 'group',
  label: 'Default',
  cls: 'lettering-default',
  controls: [
    { type: 'font', path: 'poster.style', fonts: families },
    { type: 'textStyle', path: 'poster.style' },
    { type: 'range', path: 'poster.style.size', label: 'Size', min: 5, max: 300, step: 0.5, unit: 'pt' },
    { type: 'range', path: 'poster.style.letterSpacing', label: 'Letter spacing', min: 0, max: 1.5, step: 0.01, unit: 'em' },
    { type: 'textCase', path: 'poster.style' },
    { type: 'range', path: 'poster.style.curve', label: 'Curve', min: -1, max: 1, step: 0.01 },
    { type: 'textBox', path: 'poster.style', unit: 'pt' },
  ],
};

function lettering(k: PosterTextKey, min: number, max: number, step: number): Control[] {
  const p = `poster.${k}`;
  return [
    { type: 'font', path: p, fonts: families },
    { type: 'textStyle', path: p },
    { type: 'inherit', path: `${p}.size`, label: 'Size', min, max, step, unit: 'pt', fallback: () => settings.poster.style.size * TEXT_SIZE[k] },
    { type: 'inherit', path: `${p}.letterSpacing`, label: 'Letter spacing', min: 0, max: 1.5, step: 0.01, unit: 'em', fallback: () => settings.poster.style.letterSpacing },
    { type: 'textCase', path: p },
    { type: 'inherit', path: `${p}.curve`, label: 'Curve', min: -1, max: 1, step: 0.01, fallback: () => settings.poster.style.curve },
    { type: 'textBox', path: p, unit: 'pt' },
  ];
}

const poiTypes: Control[] = [
  { type: 'heading', text: 'Type' },
  { type: 'toggle', path: 'labels.poiMarker', label: 'Dot marker' },
  ...Object.keys(POI_GROUPS).map((g): Control => ({ type: 'toggle', path: `labels.poiGroups.${g}`, label: g[0].toUpperCase() + g.slice(1) })),
  { type: 'note', text: 'Place-of-interest names only exist in zoom-14 data. Set Label data to All under Placement, or tick Force show above, to see them zoomed out.' },
];

type ForceControl = Extract<Control, { type: 'line' | 'area' | 'labelClass' }>;
const forcedOff = new Map<ForcePath, string>();
const forceLabel = (p: ForcePath) => sections.flatMap((s) => s.controls).find((c): c is ForceControl => (c.type === 'line' || c.type === 'area' || c.type === 'labelClass') && c.path === p)?.label ?? p;

function enforceForceFloors() {
  const z = map.getZoom();
  for (const p of FORCE_PATHS) if (forced(settings, p).force) forcedOff.delete(p);
  const off = FORCE_PATHS.filter((p) => forced(settings, p).force && z < forceFloor(settings, p));
  if (!off.length) return false;
  for (const p of off) {
    forced(settings, p).force = false;
    const floor = forceFloor(settings, p);
    forcedOff.set(p, `Turned off at zoom ${z.toFixed(1)}, since ${forceLabel(p).toLowerCase()} can only be forced from zoom ${floor} or closer. Click to zoom to ${floor} and turn it back on.`);
  }
  panel.refresh();
  return true;
}

const present = (p: ForcePath) => () => {
  const from = unforcedZoom(settings, p);
  return map.getZoom() >= from ? from : null;
};

const minzoomForceInfo = (p: 'layers.bridge' | 'layers.boundary', note: string): ForceInfo => ({ note, off: () => null, restore: () => {}, present: present(p) });

const forceInfo = (p: FloorPath): ForceInfo => ({
  note: () => {
    const floor = forceFloor(settings, p);
    const near = forced(settings, p).force && map.getZoom() < floor + 1 ? ` The map is at ${map.getZoom().toFixed(1)}, close to that limit.` : '';
    return `Keeps them showing when zoomed out, from zoom-${forceDataZoom(settings, p)} data, whatever Min zoom says. Works down to zoom ${floor}; zooming out further turns it off.${near} Slower when zoomed out.`;
  },
  off: () => (forced(settings, p).force ? null : (forcedOff.get(p) ?? null)),
  present: present(p),
  restore: () => {
    forcedOff.delete(p);
    const turnOn = () => {
      forced(settings, p).force = true;
      panel.refresh();
      apply('style');
    };
    const floor = forceFloor(settings, p);
    if (map.getZoom() >= floor) return turnOn();
    panel.refresh();
    map.once('moveend', turnOn);
    map.easeTo({ zoom: floor, duration: 600 });
  },
});

const CLEARLY_BETTER_FILL = 1.15;
const turnAdvice = () => {
  if (!placeOnly(settings)) return null;
  const rotated = settings.export.rotate;
  const now = fillFraction(settings, rotated), other = fillFraction(settings, !rotated);
  return { now, other, hot: other > now * CLEARLY_BETTER_FILL };
};
const percent = (v: number) => `${Math.round(v * 100)}%`;
const rotateHint: Hint = {
  hot: () => !!turnAdvice()?.hot,
  act: () => {
    settings.export.rotate = !settings.export.rotate;
    panel.refresh();
    apply('frame');
    fitPlace();
  },
  text: () => {
    const advice = turnAdvice();
    if (!advice) return 'Turns the poster sideways, swapping width and height. With Place only on, this turns yellow when the place would fill more of the map the other way.';
    const name = settings.labels.searchedName || 'The place';
    const way = settings.export.rotate ? 'upright' : 'rotated';
    return `${name} fills ${percent(advice.now)} of the map; ${way}, it would fill ${percent(advice.other)}.${advice.hot ? ' Click to turn the poster.' : ''}`;
  },
};

const unit = () => settings.export.unit;
const POSTER = 'Poster', STYLE = 'Style';
const sections: Section[] = [
  {
    group: POSTER,
    title: 'Size',
    icon: ICONS.size,
    open: true,
    controls: [
      { type: 'number', path: 'export.width', label: 'Width', step: 0.25, unit },
      { type: 'number', path: 'export.height', label: 'Height', step: 0.25, unit },
      { type: 'toggle', path: 'export.rotate', label: 'Rotate', hint: rotateHint },
      { type: 'select', path: 'export.unit', label: 'Unit', options: [['in', 'Inches'], ['cm', 'Centimetres']] },
      { type: 'number', path: 'export.dpi', label: 'DPI', min: 36, max: 1200, step: 1 },
      { type: 'custom', render: zoomControl },
      { type: 'select', path: 'previewQuality', label: 'Preview resolution', options: [['0.5', 'Low'], ['0.75', 'Medium'], ['1', 'Standard'], ['2', 'Sharp']] },
      {
        type: 'note',
        text: () => {
          const { width, height } = exportPixels(settings);
          const turned = settings.export.rotate ? ' Rotated, so width and height are swapped.' : '';
          return `Exports at ${width} × ${height} px (${((width * height) / 1e6).toFixed(1)} MP) whatever the preview resolution.${turned}`;
        },
      },
    ],
  },
  {
    group: POSTER,
    title: 'Layout',
    icon: ICONS.layout,
    controls: [
      { type: 'number', path: 'poster.margins.top', label: 'Top margin', min: 0, step: 0.1, unit },
      { type: 'number', path: 'poster.margins.bottom', label: 'Bottom margin', min: 0, step: 0.1, unit },
      { type: 'number', path: 'poster.margins.left', label: 'Left margin', min: 0, step: 0.1, unit },
      { type: 'number', path: 'poster.margins.right', label: 'Right margin', min: 0, step: 0.1, unit },
      { type: 'select', path: 'poster.border', label: 'Border', options: ['none', 'single', 'double'] },
      { type: 'range', path: 'poster.borderWidth', label: 'Border weight', min: 0.25, max: 6, step: 0.05, unit: 'pt' },
      { type: 'color', path: 'poster.textColor', label: 'Border & text' },
      { type: 'note', text: 'Margins, border and text show in Preview and the export. Margins print plain white.' },
    ],
  },
  {
    group: POSTER,
    title: 'Text',
    icon: ICONS.title,
    controls: [
      textDefault,
      {
        type: 'group',
        label: 'Title',
        show: 'poster.title.show',
        controls: [
          { type: 'text', path: 'poster.title.text', label: 'Text', placeholder: () => settings.labels.searchedName || 'Searched place' },
          ...lettering('title', 8, 300, 1),
          { type: 'select', path: 'poster.title.align', label: 'Align', options: ['left', ['center', 'Centre'], 'right'] },
          { type: 'range', path: 'poster.title.offset', label: 'Nudge', min: -200, max: 200, step: 1, unit: 'pt' },
          { type: 'note', text: 'Align and Nudge move the subtitle with the title.' },
        ],
      },
      {
        type: 'group',
        label: 'Subtitle',
        show: 'poster.subtitle.show',
        controls: [
          { type: 'text', path: 'poster.subtitle.text', label: 'Text', placeholder: 'Optional' },
          ...lettering('subtitle', 6, 120, 1),
        ],
      },
      {
        type: 'group',
        label: 'Credits',
        show: 'poster.credits.show',
        controls: [
          { type: 'text', path: 'poster.credits.text', label: 'Text', placeholder: DEFAULT_ATTRIBUTION },
          { type: 'note', text: 'Leave empty for the default credit, which follows each project’s print guidelines. It credits OpenStreetMap contributors with openstreetmap.org/copyright, which carries the licence, plus “© OpenMapTiles” and OpenFreeMap. A custom credit should keep those parts and stay legible (about 8 pt or larger).' },
          ...lettering('credits', 5, 60, 0.5),
          { type: 'range', path: 'poster.credits.offset', label: 'Gap below map', min: 0, max: 144, step: 1, unit: 'pt' },
        ],
      },
      {
        type: 'group',
        label: 'Date',
        show: 'poster.date.show',
        controls: [
          { type: 'text', path: 'poster.date.text', label: 'Text', placeholder: currentMonthYear },
          ...lettering('date', 5, 60, 0.5),
          { type: 'range', path: 'poster.date.offset', label: 'Gap below map', min: 0, max: 144, step: 1, unit: 'pt' },
        ],
      },
      ...(import.meta.env.DEV ? [addFont(posterFontTargets)] : []),
    ],
  },
  {
    group: STYLE,
    title: 'Search',
    icon: ICONS.place,
    open: true,
    controls: [
      { type: 'heading', text: 'Framing' },
      { type: 'toggle', path: 'target.placeOnly', label: 'Place only' },
      {
        type: 'when',
        mute: true,
        test: () => settings.target.placeOnly,
        controls: [
          { type: 'select', path: 'target.edge', label: 'Edge', options: ['none', 'rule', 'rings', 'ghost'] },
          { type: 'select', path: 'target.outside', label: 'Outside the limits', options: ['white', ['paper', 'Map paper']] },
          { type: 'range', path: 'target.fitPadding', label: 'Fit padding', min: 0, max: 40, step: 1, unit: '%' },
          {
            type: 'note',
            text: () =>
              placeOnly(settings)
                ? 'Fits the place’s limits to the map and draws nothing past them in Preview and the export. Labels outside are left out; the title carries the name. Rotate, under Size, turns yellow when the place would fit better turned.'
                : 'Search for a town or city: Place only needs its boundary, and a searched point or road has none.',
          },
        ],
      },
      {
        type: 'when',
        mute: true,
        test: () => !settings.target.placeOnly,
        controls: [
          { type: 'toggle', path: 'target.offset', label: 'Offset from centre' },
          { type: 'range', path: 'target.up', label: 'Up', min: -100, max: 100, step: 1, unit: '%' },
          { type: 'range', path: 'target.right', label: 'Right', min: -100, max: 100, step: 1, unit: '%' },
          { type: 'note', text: () => (settings.target.at ? 'Percent of the distance from the map centre to its edge. Negative values move it down or left.' : 'Search for a place first. It will then sit here instead of the centre.') },
        ],
      },
      { type: 'heading', text: 'Label' },
      { type: 'custom', render: searchedInfo },
      { type: 'range', path: 'labels.searchedScale', label: 'Size', min: 0.5, max: 4, step: 0.05, unit: '×' },
    ],
  },
  {
    group: STYLE,
    title: 'Background',
    icon: ICONS.colour,
    controls: [
      { type: 'custom', render: themeControl },
      { type: 'range', path: 'adjust.brightness', label: 'Brightness', min: -1, max: 1, step: 0.01 },
      { type: 'range', path: 'adjust.contrast', label: 'Contrast', min: -1, max: 1, step: 0.01 },
      { type: 'range', path: 'adjust.saturation', label: 'Saturation', min: -1, max: 1, step: 0.01 },
      { type: 'range', path: 'adjust.hue', label: 'Hue shift', min: -180, max: 180, step: 1, unit: '°' },
      { type: 'range', path: 'adjust.warmth', label: 'Warmth', min: -1, max: 1, step: 0.01 },
      { type: 'range', path: 'adjust.fade', label: 'Fade to paper', min: 0, max: 1, step: 0.01 },
      { type: 'heading', text: 'Base colours' },
      { type: 'color', path: 'palette.paper', label: 'Paper / land' },
      { type: 'color', path: 'palette.label', label: 'Labels' },
      { type: 'color', path: 'palette.waterLabel', label: 'Water labels' },
      { type: 'heading', text: 'Paper grain' },
      { type: 'range', path: 'paper.grain', label: 'Grain', min: 0, max: 1, step: 0.01 },
      { type: 'range', path: 'paper.grainSize', label: 'Grain size', min: 0.5, max: 6, step: 0.1 },
    ],
  },
  {
    group: STYLE,
    title: 'Water',
    icon: ICONS.water,
    controls: [
      { type: 'color', path: 'palette.water', label: 'Tint' },
      { type: 'range', path: 'water.fillOpacity', label: 'Tint opacity', min: 0, max: 1, step: 0.01 },
      { type: 'line', path: 'layers.waterway', label: 'Rivers & streams', extras: [{ type: 'toggle', path: 'layers.waterway.intermittent', label: 'Dash seasonal ones' }] },
      { type: 'heading', text: 'Engraved lines' },
      { type: 'toggle', path: 'water.enabled', label: 'Show lines' },
      { type: 'toggle', path: 'water.inland', label: 'Lakes & rivers too' },
      { type: 'color', path: 'palette.waterLines', label: 'Line colour' },
      { type: 'range', path: 'water.rings', label: 'Lines', min: 0, max: 200, step: 1 },
      { type: 'range', path: 'water.spacing', label: 'Spacing', min: 0.8, max: 15, step: 0.1 },
      { type: 'range', path: 'water.growth', label: 'Spacing growth', min: 1, max: 1.4, step: 0.005 },
      { type: 'range', path: 'water.lineWidth', label: 'Line width', min: 0.15, max: 4, step: 0.05 },
      { type: 'range', path: 'water.opacity', label: 'Opacity', min: 0, max: 1, step: 0.01 },
      { type: 'range', path: 'water.falloff', label: 'Fade-out', min: 0, max: 5, step: 0.05 },
      { type: 'range', path: 'water.shoreWidth', label: 'Shoreline width', min: 0, max: 5, step: 0.05 },
      { type: 'range', path: 'water.jitter', label: 'Hand wobble', min: 0, max: 1.5, step: 0.01 },
      { type: 'range', path: 'water.jitterScale', label: 'Wobble size', min: 5, max: 300, step: 1 },
    ],
  },
  {
    group: STYLE,
    title: 'Land',
    icon: ICONS.land,
    controls: [
      { type: 'area', path: 'layers.landuse', label: 'Residential areas' },
      { type: 'area', path: 'layers.industrial', label: 'Commercial & industrial' },
      { type: 'area', path: 'layers.institution', label: 'Schools, colleges, hospitals' },
      { type: 'area', path: 'layers.park', label: 'Parks' },
      { type: 'area', path: 'layers.cemetery', label: 'Cemeteries' },
      { type: 'area', path: 'layers.recreation', label: 'Sports grounds & playgrounds' },
      { type: 'area', path: 'layers.grass', label: 'Grass & farmland' },
      { type: 'area', path: 'layers.wood', label: 'Woods' },
      { type: 'area', path: 'layers.wetland', label: 'Wetlands' },
      { type: 'area', path: 'layers.bare', label: 'Sand, beach & rock' },
      { type: 'area', path: 'layers.airport', label: 'Airport grounds' },
      { type: 'area', path: 'layers.pier', label: 'Piers, wharves & bridge decks' },
      {
        type: 'area',
        path: 'layers.limits',
        label: 'Searched place limits',
        note: () => (settings.target.limits.length ? 'Tints the searched place’s own boundary, like the reference’s corporate limits.' : 'Search for a town or city to get its boundary.'),
      },
    ],
  },
  {
    group: STYLE,
    title: 'Buildings',
    icon: ICONS.buildings,
    controls: [
      {
        type: 'area',
        path: 'layers.building',
        label: 'Buildings',
        force: forceInfo('layers.building'),
        extras: [{ type: 'toggle', path: 'layers.building.houses', label: 'Individual houses' }],
        note: () => {
          const b = settings.layers.building;
          const floor = forceFloor(settings, 'layers.building');
          return (
            `Showing from zoom ${b.force ? floor : Math.max(floor, b.minzoom)}` +
            (!b.force && b.minzoom < floor ? ` (Min zoom ${b.minzoom} is below the lowest supported, ${floor})` : '') +
            `. Houses only exist in zoom-14 data, and zoom 13 has merged blocks. Each zoom below that merges 4× more tiles, and zoom ${floor} already needs 256 per tile.`
          );
        },
      },
    ],
  },
  {
    group: STYLE,
    title: 'Roads',
    icon: ICONS.roads,
    controls: [
      { type: 'select', path: 'layers.roadDetail', label: 'Road data', options: DETAILS },
      { type: 'line', path: 'layers.motorway', label: 'Highways', force: forceInfo('layers.motorway'), extras: [{ type: 'toggle', path: 'layers.motorway.double', label: 'Double-ruled' }] },
      { type: 'line', path: 'layers.major', label: 'Major roads', force: forceInfo('layers.major') },
      { type: 'line', path: 'layers.tertiary', label: 'Secondary roads', force: forceInfo('layers.tertiary') },
      { type: 'line', path: 'layers.minor', label: 'Residential streets', force: forceInfo('layers.minor') },
      { type: 'line', path: 'layers.service', label: 'Service roads', force: forceInfo('layers.service'), extras: [{ type: 'toggle', path: 'layers.service.driveways', label: 'Driveways & aisles' }] },
      { type: 'line', path: 'layers.path', label: 'Paths & tracks', force: forceInfo('layers.path') },
      { type: 'line', path: 'layers.bridge', label: 'Bridge rules', force: minzoomForceInfo('layers.bridge', 'Draws bridge rules wherever their road shows, whatever Min zoom says.') },
      { type: 'line', path: 'layers.rail', label: 'Railways', force: forceInfo('layers.rail'), extras: [{ type: 'toggle', path: 'layers.rail.ties', label: 'Cross-ties' }] },
      { type: 'line', path: 'layers.ferry', label: 'Ferry routes', force: forceInfo('layers.ferry') },
      { type: 'line', path: 'layers.runway', label: 'Runways', force: forceInfo('layers.runway'), extras: [{ type: 'toggle', path: 'layers.runway.taxiways', label: 'Taxiways' }] },
      { type: 'note', text: 'Residential streets start at zoom 12 in the map data. Service roads (school drives) and paths start at 13, driveways and parking aisles at 14. More shows residential streets from zoom 8. All shows every road and path from zoom 10, slower when zoomed out. Then lower each type’s Min zoom and raise its Min width. Or tick Force show on one type to keep just it as you zoom out.' },
    ],
  },
  {
    group: STYLE,
    title: 'Borders',
    icon: ICONS.borders,
    controls: [
      { type: 'line', path: 'layers.boundary', label: 'National & state borders', force: minzoomForceInfo('layers.boundary', 'Shows them at every zoom, whatever Min zoom says.') },
      { type: 'line', path: 'layers.county', label: 'County lines', force: forceInfo('layers.county') },
      { type: 'line', path: 'layers.town', label: 'Town & city lines', force: forceInfo('layers.town') },
    ],
  },
  {
    group: STYLE,
    title: 'Labels',
    icon: ICONS.labels,
    controls: [
      { type: 'labelDefault', path: 'labels.style', fonts: families },
      ...LABEL_CLASSES.map(([k, label, force]): Control => ({ type: 'labelClass', path: `labels.${k}`, label, fonts: families, force: force ? forceInfo(`labels.${k}` as FloorPath) : undefined, extras: k === 'poi' ? poiTypes : undefined })),
      { type: 'note', text: 'Each label follows Default until you change it there.' },
      { type: 'heading', text: 'Placement' },
      { type: 'select', path: 'labels.detail', label: 'Label data', options: DETAILS },
      { type: 'note', text: 'Standard shows what each zoom normally includes. More adds suburbs and hamlets at every zoom (from zoom 7). All adds every neighbourhood and place of interest (from zoom 10), slower when zoomed out. Then lower each label’s Min zoom.' },
      { type: 'range', path: 'labels.padding', label: 'Spacing', min: 0, max: 30, step: 0.5, unit: 'px' },
      { type: 'toggle', path: 'labels.allowOverlap', label: 'Allow overlaps' },
      { type: 'range', path: 'labels.framePadding', label: 'Edge padding', min: 0, max: 60, step: 1, unit: 'px' },
      { type: 'range', path: 'labels.maxShift', label: 'Max nudge', min: 0, max: 400, step: 5, unit: 'px' },
      ...(import.meta.env.DEV ? [addFont(labelFontTargets)] : []),
    ],
  },
];

const panel = new Panel(
  panelBody,
  () => settings,
  (paths, kind) => {
    apply(kind);
    if (paths.some((p) => REFITS_PLACE.test(p))) fitPlace();
  },
  () => templateDefaults(settings.template),
  effectiveSettings,
);
panel.build(sections);
syncTemplates();
apply('init');
// A first visit opens framed on the start place, exactly as a search for it would leave the map.
if (firstVisit && !fitPlace()) showTarget(placeZoom(map, frameRect(), stage, START_PLACE.bounds), false);
