import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import type { FeatureCollection } from 'geojson';
import { TEMPLATES, applyTemplate, closestTemplate, startSettings, templateColours, templateDefaults } from './templates';
import { BUNDLED_FONTS, DETAILS, POI_GROUPS, TEXT_SIZE, THEMES, applyTheme, exportPixels, posterSize, loadPresets, loadSettings, savePresets, saveSettings, withDefaults, type ExportFormat, type Mode, type PoiGroup, type PosterTextKey, type Settings } from './settings';
import { effective } from './colors';
import { buildStyle, EMPTY_FC, FORCE_PATHS, forced, forceDataZoom, forceFloor, ORIGINAL_STYLE_URL, type ForcePath, type StyleExtras } from './style/vintage';
import { attachPatterns } from './style/patterns';
import { registerTileProtocols } from './style/tiles';
import { fitLabels } from './labels/fit';
import { WaterPreview, type Corners } from './waterlines/render';
import { drawGrain } from './paper';
import { Panel, el, numberBox, row, selectBox, setPath, type ChangeKind, type Control, type ForceInfo, type Hint, type Section } from './ui';
import { drawLimits, fillFraction, limitsBounds, placeOnly, projectLimits } from './limits';
import { ICONS, MATERIAL, icon, materialIcon } from './icons';
import { FORMATS, download, maxCanvasDim, renderPoster } from './export';
import { createSearch } from './search';
import { posterLayout, drawDecor, currentMonthYear, DEFAULT_ATTRIBUTION, type Rect } from './poster';
import { createFontPicker } from './fontpicker';
import { families, loadFonts, parseFace, setFaces } from './fonts';

let settings: Settings = loadSettings(startSettings());
if (!TEMPLATES[settings.template]) settings.template = closestTemplate(settings);
const S = () => settings;

const stage = document.getElementById('stage')!;
const paper = document.getElementById('paper')!;
const grainCanvas = document.getElementById('grain') as HTMLCanvasElement;
const frameEl = document.getElementById('frame')!;
const decorCanvas = document.getElementById('decor') as HTMLCanvasElement;
const limitsCanvas = document.getElementById('limits') as HTMLCanvasElement;

// Fonts: bundled ones plus anything added from Google Fonts (public/fonts/fonts.json).
let fonts = [...BUNDLED_FONTS];
try {
  const list: string[] = await (await fetch('/fonts/fonts.json')).json();
  fonts = [...new Set([...fonts, ...list])];
} catch {}
// Labels are rendered from these web fonts, so they must be ready before the map draws.
await loadFonts(fonts);
setFaces(fonts); // label Bold and Italic pick among these faces

// Settings with the global colour adjustments baked in; everything visual reads this.
const E = () => effective(settings);

// Point labels are redrawn from these computed copies (labels/fit.ts); the water raster comes from WaterPreview.
let fitted: FeatureCollection = EMPTY_FC;
let waterImage: StyleExtras['water'];

const currentStyle = () => (settings.mode === 'original' ? ORIGINAL_STYLE_URL : buildStyle(E(), { labels: { mode: 'ghost', data: fitted }, water: waterImage }));

// MapLibre v6 resolves its worker relative to its own module, which Vite's dep pre-bundling breaks.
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
// The credit starts closed, as just its ⓘ button. MapLibre opens it once the credit text loads (and closes it
// only on the first drag), so close it the first time it opens; the button still opens it.
const attrib = map.getContainer().querySelector<HTMLElement>('.maplibregl-ctrl-attrib');
if (attrib) {
  const shut = new MutationObserver(() => {
    if (!attrib.classList.contains('maplibregl-compact-show')) return;
    attrib.classList.remove('maplibregl-compact-show');
    shut.disconnect();
  });
  shut.observe(attrib, { attributes: true, attributeFilter: ['class'] });
  // Its button folds the credit open out of the button and shut back into it, like the panel: the box grows or
  // shrinks from its left edge, the credit stays put beside the button and is clipped, and it fades in or out.
  const details = attrib as HTMLDetailsElement;
  const inner = attrib.querySelector<HTMLElement>('.maplibregl-ctrl-attrib-inner')!;
  const rootStyle = getComputedStyle(document.documentElement);
  const fold = { duration: parseFloat(rootStyle.getPropertyValue('--fold')) * 1000, easing: rootStyle.getPropertyValue('--move-ease').trim(), fill: 'forwards' as const };
  const setShown = (show: boolean) => {
    attrib.classList.toggle('maplibregl-compact-show', show);
    details.open = show;
    return [`${attrib.offsetWidth}px`, `${attrib.offsetHeight}px`];
  };
  let folding: Animation[] = [];
  attrib.addEventListener('click', (e) => {
    if (!(e.target as Element).closest('.maplibregl-ctrl-attrib-button') || !attrib.classList.contains('maplibregl-compact')) return;
    e.preventDefault(); // stands in for the summary's own toggle and MapLibre's
    e.stopPropagation();
    const opening = !attrib.classList.contains('maplibregl-compact-show');
    // Start from wherever it is, even part-way through a fold the other way.
    const from = [`${attrib.offsetWidth}px`, `${attrib.offsetHeight}px`];
    const fromOpacity = attrib.classList.contains('folding') ? getComputedStyle(inner).opacity : opening ? '0' : '1';
    folding.forEach((a) => a.cancel());
    attrib.classList.remove('folding');
    inner.style.width = '';
    const shutSize = setShown(false);
    const openSize = setShown(true); // the fold runs in the open state, whichever way it goes
    const to = opening ? openSize : shutSize;
    inner.style.width = `${inner.getBoundingClientRect().width}px`; // unrounded, or the last word wraps
    attrib.classList.add('folding');
    const box = attrib.animate({ width: [from[0], to[0]], height: [from[1], to[1]] }, fold);
    folding = [box, inner.animate({ opacity: [fromOpacity, opening ? '1' : '0'] }, fold)];
    box.onfinish = () => {
      if (folding[0] !== box) return; // a later click has taken over
      attrib.classList.remove('folding');
      inner.style.width = '';
      if (!opening) setShown(false);
      folding.forEach((a) => a.cancel());
      folding = [];
    };
  }, true);
}
map.touchPitch.disable();
map.dragRotate.disable();

// --- poster frame ---------------------------------------------------------
// The map runs under the floating panel; the poster is centred in the space to its right,
// and stays there while the panel is hidden so the framing never jumps.
const cssPx = (name: string) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
const GAP = cssPx('--gap');
const DEFAULT_PANEL_W = cssPx('--panel-w'); // styles.css; the panel's right edge can be dragged wider or narrower
let panelEdge = GAP + DEFAULT_PANEL_W; // the panel's left offset plus its width
// On a narrow screen, too little room is left beside the panel: centre on the whole stage instead.
const panelInset = () => (stage.clientWidth - panelEdge < 320 ? 0 : panelEdge);
const posterNow = () => {
  const off = panelInset();
  const l = posterLayout(settings, stage.clientWidth - off, stage.clientHeight);
  return { ...l, map: { ...l.map, x: l.map.x + off }, poster: { ...l.poster, x: l.poster.x + off } };
};
const frameRect = () => posterNow().map;

function layoutFrame() {
  const { poster, map } = posterNow();
  // Only Preview shows the frame (styles.css), around the whole poster; Original and Styled show the map unframed.
  const f = settings.mode === 'preview' ? poster : map;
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
  grainCanvas.width = Math.round(w * q);
  grainCanvas.height = Math.round(h * q);
  grainCanvas.style.width = `${w}px`;
  grainCanvas.style.height = `${h}px`;
  const ctx = grainCanvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, grainCanvas.width, grainCanvas.height);
  const { poster, map: m } = posterNow();
  drawGrain(ctx, grainCanvas.width, grainCanvas.height, q, settings, [-poster.x, -poster.y]);
  // In Preview the grain covers only the map, as in the export (margins stay flat).
  grainCanvas.style.clipPath = settings.mode === 'preview' ? `inset(${m.y}px ${w - m.x - m.width}px ${h - m.y - m.height}px ${m.x}px)` : '';
}

// Margins, border, title and footer over the map in Preview (the export uses the same drawDecor).
let decorGen = 0;
async function drawPreviewDecor() {
  const gen = ++decorGen;
  const q = settings.previewQuality;
  const w = stage.clientWidth, h = stage.clientHeight;
  const c = document.createElement('canvas');
  c.width = Math.round(w * q);
  c.height = Math.round(h * q);
  if (settings.mode === 'preview') {
    const { poster, map, pxPerInch } = posterNow();
    const scale = (r: Rect) => ({ x: r.x * q, y: r.y * q, width: r.width * q, height: r.height * q });
    await drawDecor(c.getContext('2d')!, E(), scale(poster), scale(map), pxPerInch * q);
  }
  if (gen !== decorGen) return;
  decorCanvas.width = c.width;
  decorCanvas.height = c.height;
  decorCanvas.style.width = `${w}px`;
  decorCanvas.style.height = `${h}px`;
  decorCanvas.getContext('2d')!.drawImage(c, 0, 0);
}

// Place only: in Preview everything past the searched place's limits is painted over (limits.ts), every frame
// the map draws, so the edge follows it while it moves. `look` is E() as of the last change.
let look = E();
function drawPreviewLimits() {
  const on = settings.mode === 'preview' && placeOnly(settings);
  limitsCanvas.style.display = on ? '' : 'none';
  if (!on) return;
  const q = settings.previewQuality;
  const w = Math.round(stage.clientWidth * q), h = Math.round(stage.clientHeight * q);
  if (limitsCanvas.width !== w || limitsCanvas.height !== h) {
    limitsCanvas.width = w;
    limitsCanvas.height = h;
    limitsCanvas.style.width = `${stage.clientWidth}px`;
    limitsCanvas.style.height = `${stage.clientHeight}px`;
  }
  const ctx = limitsCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);
  const { map: m, pxPerInch } = posterNow();
  const rings = projectLimits(settings.target.limits, (at) => {
    const p = map.project(at);
    return [p.x * q, p.y * q];
  });
  drawLimits(ctx, rings, { x: m.x * q, y: m.y * q, width: m.width * q, height: m.height * q }, look, { pt: (pxPerInch * q) / 72, css: q });
}
map.on('render', drawPreviewLimits);

/** Place only: fits the limits into the map area, Fit padding clear of its edges. False when there are no limits. */
function fitPlace(animate = false) {
  if (!placeOnly(settings)) return false;
  const f = frameRect();
  const k = settings.target.fitPadding / 100;
  const px = f.width * k, py = f.height * k;
  // As in search.ts, the padding confines the fit to the frame rather than the whole stage.
  const padding = { top: f.y + py, left: f.x + px, bottom: stage.clientHeight - f.y - f.height + py, right: stage.clientWidth - f.x - f.width + px };
  const cam = map.cameraForBounds(limitsBounds(settings.target.limits), { padding, bearing: 0 });
  if (!cam) return false;
  if (animate) map.flyTo({ ...cam, duration: 1400 });
  else map.jumpTo(cam);
  return true;
}
// Changes that move or resize the map area, after which Place only fits the limits to it again.
const REFIT = /^(export\.(width|height|rotate)|poster\.margins\.|target\.(placeOnly|fitPadding)$)/;

// --- water ----------------------------------------------------------------
// isStyleLoaded() also waits for tiles, so the layer list is what tells us the style itself is ready.
function syncWater() {
  if (!waterImage || settings.mode === 'original' || !map.getLayer('waterway')) return;
  const src = map.getSource('waterlines') as maplibregl.ImageSource | undefined;
  if (src) src.updateImage(waterImage);
  else {
    map.addSource('waterlines', { type: 'image', ...waterImage });
    map.addLayer({ id: 'waterlines', type: 'raster', source: 'waterlines', paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, 'waterway');
  }
}
map.on('style.load', syncWater);

const water = new WaterPreview(
  map,
  E,
  () => {
    const f = frameRect();
    return [f.x, f.y];
  },
  (url: string, coordinates: Corners) => {
    waterImage = { url, coordinates };
    syncWater();
  },
);

// --- settings changes -----------------------------------------------------
let saveTimer = 0;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => saveSettings(settings), 300);
}

let styleTimer = 0;
function applyStyle(full = false) {
  cancelAnimationFrame(styleTimer);
  styleTimer = requestAnimationFrame(() => {
    if (settings.mode === 'original' && !full) return;
    map.setStyle(currentStyle(), { diff: !full });
  });
}

const searchedSyncs: (() => void)[] = [];

function apply(kind: ChangeKind | 'all' | 'init') {
  const is = (...kinds: (ChangeKind | 'all' | 'init')[]) => kinds.includes(kind);
  if (is('style', 'all', 'init')) enforceForceFloors();
  searchedSyncs.forEach((f) => f());
  if (is('palette', 'all', 'init')) paper.style.background = E().palette.paper;
  if (is('style', 'palette')) applyStyle();
  if (is('mode', 'quality', 'all')) {
    // Full rebuild: switches style, and regenerates fill patterns at the new pixel ratio.
    if (map.getPixelRatio() !== settings.previewQuality) map.setPixelRatio(settings.previewQuality);
    applyStyle(true);
  }
  if (is('mode', 'quality', 'all', 'init')) syncModeUI();
  if (is('target')) showTarget();
  // The water's wobble noise is anchored to the map area, so frame changes re-engrave too.
  if (is('mask', 'all')) water.update(true);
  else if (is('water', 'palette', 'mode', 'quality', 'frame')) water.update(false);
  if (is('grain', 'frame', 'mode', 'quality', 'all', 'init')) drawPreviewGrain();
  if (is('frame', 'mode', 'all', 'init')) {
    layoutFrame();
    updateExportInfo();
  }
  if (!is('water', 'mask', 'grain', 'none')) drawPreviewDecor();
  if (is('style', 'palette', 'mode', 'quality', 'frame', 'all')) requestFit();
  look = E();
  drawPreviewLimits();
  if (kind !== 'init') persist();
}

// --- computed labels ------------------------------------------------------
// Runs on the next 'idle' after a move or style change; the flag stops setData's own idle from looping.
let fitPending = false;
function requestFit() {
  fitPending = true;
  map.triggerRepaint();
}
map.on('idle', async () => {
  if (!fitPending || settings.mode === 'original') return;
  fitPending = false;
  const preview = settings.mode === 'preview';
  const area = preview ? frameRect() : { x: 0, y: 0, width: stage.clientWidth, height: stage.clientHeight };
  fitted = await fitLabels(map, area, E(), preview);
  (map.getSource('fitted') as maplibregl.GeoJSONSource | undefined)?.setData(fitted);
});
map.on('zoomend', () => {
  if (enforceForceFloors()) apply('style');
  panel.refresh(); // Force show notes say how near the map is to their limit
});
map.on('moveend', () => {
  const c = map.getCenter();
  settings.view = { center: [+c.lng.toFixed(5), +c.lat.toFixed(5)], zoom: +map.getZoom().toFixed(3), bearing: map.getBearing() };
  persist();
  requestFit();
});

function relayout() {
  map.resize();
  layoutFrame();
  drawPreviewGrain();
  drawPreviewDecor();
  requestFit();
}
new ResizeObserver(relayout).observe(stage);

// --- panel width: drag the panel's right edge; double-click it, or reload, for the default ---------
const PANEL_MIN = 240;
const panelMax = () => Math.max(PANEL_MIN, Math.min(560, window.innerWidth / 2));
const panelResize = el('div', { class: 'panel-resize', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Panel width', tabindex: '0', title: 'Drag to resize. Double-click for the default width.' });
let relayoutQueued = false;
let appliedInset: number | null = null; // the frame's inset as last laid out; null until the first layout
function setPanelWidth(w: number) {
  const width = Math.round(Math.min(panelMax(), Math.max(PANEL_MIN, w)));
  document.documentElement.style.setProperty('--panel-w', `${width}px`);
  panelEdge = GAP + width;
  panelResize.setAttribute('aria-valuenow', String(width));
  panelResize.setAttribute('aria-valuemin', String(PANEL_MIN));
  panelResize.setAttribute('aria-valuemax', String(Math.round(panelMax())));
  // The frame re-centres beside the panel, once per frame while dragging.
  if (!relayoutQueued) {
    relayoutQueued = true;
    requestAnimationFrame(() => {
      relayoutQueued = false;
      relayout();
      // The frame's centre moves by half the change in inset; pan the map with it so the same place stays framed.
      const inset = panelInset();
      if (appliedInset !== null && inset !== appliedInset) map.panBy([(appliedInset - inset) / 2, 0], { animate: false });
      appliedInset = inset;
    });
  }
}
document.getElementById('panel')!.append(panelResize);
localStorage.removeItem('map-art:panel-width'); // widths were once remembered; each load now starts at the default
setPanelWidth(DEFAULT_PANEL_W);
panelResize.onpointerdown = (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  panelResize.setPointerCapture(e.pointerId);
  document.body.classList.add('resizing-panel');
  const grab = e.clientX - panelEdge; // keep the pointer where it took hold of the edge
  panelResize.onpointermove = (m) => setPanelWidth(m.clientX - grab - GAP);
  panelResize.onpointerup = panelResize.onpointercancel = () => {
    panelResize.onpointermove = panelResize.onpointerup = panelResize.onpointercancel = null;
    document.body.classList.remove('resizing-panel');
  };
};
panelResize.ondblclick = () => setPanelWidth(DEFAULT_PANEL_W);
panelResize.onkeydown = (e) => {
  const step = e.shiftKey ? 40 : 10;
  const w = panelEdge - GAP;
  if (e.key === 'ArrowLeft') setPanelWidth(w - step);
  else if (e.key === 'ArrowRight') setPanelWidth(w + step);
  else if (e.key === 'Home') setPanelWidth(PANEL_MIN);
  else if (e.key === 'End') setPanelWidth(panelMax());
  else return;
  e.preventDefault();
};
window.addEventListener('resize', () => setPanelWidth(panelEdge - GAP));

// The panel's scrollbar runs over the edge's dots, so they hide while it shows: always, when the system
// draws scrollbars that take room and the panel overflows; otherwise (overlay scrollbars) while it scrolls.
{
  const scroller = document.getElementById('panel-scroll')!;
  let scrolling = false;
  let scrollTimer = 0;
  const update = () => panelResize.classList.toggle('scrollbar-shown', scrolling || scroller.offsetWidth > scroller.clientWidth);
  scroller.addEventListener('scroll', () => {
    scrolling = true;
    clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(() => { scrolling = false; update(); }, 1000); // overlay scrollbars fade about a second after scrolling stops
    update();
  }, { passive: true });
  new ResizeObserver(update).observe(scroller); // a classic scrollbar coming or going changes its content box
  update();
}


// --- top of the panel: hide button, search, view mode -------------------------
// Puts the searched place at the frame centre, or offset toward the edges if enabled.
function showTarget(zoom?: number) {
  const t = settings.target;
  if (!t.at) return;
  const m = frameRect();
  const c = posterNow().map;
  // Offsets are measured from the frame's centre; the frame sits right of the panel, not at the stage centre.
  const fx = c.x + c.width / 2 - stage.clientWidth / 2, fy = c.y + c.height / 2 - stage.clientHeight / 2;
  const offset: [number, number] = t.offset ? [fx + (t.right / 100) * (m.width / 2), fy + (-t.up / 100) * (m.height / 2)] : [fx, fy];
  if (zoom === undefined) map.easeTo({ center: t.at, offset, duration: 0 });
  else map.flyTo({ center: t.at, zoom, offset, bearing: map.getBearing(), duration: 1400 });
}

const top = document.getElementById('panel-top')!;
const hideBtn = el('button', { type: 'button', class: 'hide-panel', 'aria-label': 'Hide panel', title: 'Hide panel' }, materialIcon(MATERIAL.map, 16)) as HTMLButtonElement;
const showBtn = document.getElementById('show-panel') as HTMLButtonElement;
showBtn.append(materialIcon(MATERIAL.map, 16));

// The panel folds up into the show tile (styles.css); the tile, and focus, take over once it has.
const panelEl = document.getElementById('panel') as HTMLElement;
// The hide and show buttons stand in for one button, but the browser moves :hover to the one taking over only
// a frame after they swap, when the fold is already over: it showed plain, then faded its hover in afresh.
// Clicked under the pointer, the button taking over holds the hover look until the pointer really leaves it.
let held: HTMLElement | null = null;
function release(e?: PointerEvent) {
  if (!held) return;
  if (e) {
    const r = held.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom) return;
  }
  held.classList.remove('held');
  held = null;
  document.removeEventListener('pointermove', release);
}
function setCollapsed(collapsed: boolean) {
  const from = collapsed ? hideBtn : showBtn, to = collapsed ? showBtn : hideBtn;
  const hovered = from.matches(':hover') || from === held;
  release();
  if (hovered) {
    held = to;
    to.classList.add('held');
    document.addEventListener('pointermove', release);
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
  panelEl.inert = true; // only now, so the hide button keeps its hover look while the panel folds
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
});

const MODES: [Mode, string, string][] = [
  ['original', 'Original', 'OpenFreeMap’s standard style, without any of the settings below'],
  ['vintage', 'Styled', 'Your style on the full live map'],
  ['preview', 'Preview', 'Exactly what will be exported. Only the poster, with labels fitted inside the frame'],
];
const modeButtons = MODES.map(([m, label, title]) => {
  const b = el('button', { type: 'button', title, 'aria-pressed': 'false' }, label) as HTMLButtonElement;
  b.onclick = () => {
    if (settings.mode === m) return;
    settings.mode = m;
    apply('mode');
  };
  return b;
});

top.append(el('div', { class: 'top-row' }, hideBtn, el('div', { class: 'searchbox' }, search)), el('div', { class: 'segmented', role: 'group', 'aria-label': 'View mode' }, ...modeButtons));

function syncModeUI() {
  modeButtons.forEach((b, i) => {
    const on = MODES[i][0] === settings.mode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  // Original ignores every setting, so they, the templates, Save and Export are all off.
  const original = settings.mode === 'original';
  document.body.classList.toggle('original', original);
  for (const id of ['panel-scroll', 'panel-foot']) (document.getElementById(id) as HTMLElement).inert = original;
  document.body.classList.toggle('preview', settings.mode === 'preview');
  updateExportInfo();
}

// --- templates ----------------------------------------------------------------
const tplButtons = Object.entries(TEMPLATES).map(([name, t]) => {
  const c = templateColours(name);
  const b = el(
    'button',
    { type: 'button', class: 'tpl', title: t.description, 'aria-pressed': 'false' },
    el('span', { class: 'tpl-swatch', style: `background:linear-gradient(135deg, ${c.paper} 0 55%, ${c.water} 55% 100%);box-shadow:inset 0 0 0 1px ${c.ink}` }),
    el('span', { class: 'tpl-name' }, name),
  ) as HTMLButtonElement;
  // Re-picking the current template does nothing; "Reset all settings" in the Save menu returns to it.
  b.onclick = () => settings.template !== name && setSettings(applyTemplate(settings, name));
  return b;
});
document.getElementById('templates')!.append(el('h2', { class: 'panel-group' }, 'Template'), el('div', { class: 'tpl-grid' }, ...tplButtons));
const syncTemplates = () => tplButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(Object.keys(TEMPLATES)[i] === settings.template)));

// --- foot: Import, then Save and Export, each with a menu ----------------------------------
type MenuItem = { label: string; checked?: boolean; disabled?: boolean; run: () => void } | 'sep';

let openMenu: (() => void) | null = null;
document.addEventListener('pointerdown', (e) => openMenu && !(e.target as Element).closest('.split') && openMenu());

/** A button with a caret that opens a small menu above it. */
function split(primary: boolean, caretLabel: string, items: () => MenuItem[]) {
  const main = el('button', { type: 'button', class: 'split-main' }) as HTMLButtonElement;
  const caret = el('button', { type: 'button', class: 'split-caret', 'aria-label': caretLabel, title: caretLabel, 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, icon(ICONS.up)) as HTMLButtonElement;
  const list = el('div', { class: 'menu', role: 'menu' });
  let isOpen = false;
  const wrap = el('div', { class: primary ? 'split primary' : 'split' }, main, caret, list);
  // The menu fades in and out with the .open class; closed, it is hidden from clicks and focus.
  const close = (focus = false) => {
    isOpen = false;
    list.classList.remove('open');
    caret.setAttribute('aria-expanded', 'false');
    openMenu = null;
    if (focus) caret.focus();
  };
  caret.onclick = () => {
    if (isOpen) return close();
    openMenu?.();
    list.replaceChildren(
      ...items().map((it) => {
        if (it === 'sep') return el('div', { class: 'menu-sep', role: 'separator' });
        const b = el('button', { type: 'button', role: it.checked === undefined ? 'menuitem' : 'menuitemradio', class: 'menu-item', 'aria-checked': it.checked === undefined ? undefined : String(it.checked) }, el('span', {}, it.label), el('span', { class: 'menu-tick' }, ...(it.checked ? [icon(ICONS.check)] : []))) as HTMLButtonElement;
        b.disabled = !!it.disabled;
        b.onclick = () => {
          close(true);
          it.run();
        };
        return b;
      }),
    );
    isOpen = true;
    list.classList.add('open');
    caret.setAttribute('aria-expanded', 'true');
    openMenu = () => close();
    (list.querySelector('button:not(:disabled)') as HTMLButtonElement | null)?.focus();
  };
  list.onkeydown = (e) => {
    const btns = [...list.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const i = btns.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') close(true);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      btns[(i + (e.key === 'ArrowDown' ? 1 : btns.length - 1)) % btns.length]?.focus();
    }
  };
  return { wrap, main };
}

const footStatus = el('div', { class: 'foot-status', role: 'status' });
let exportMsg = '';
let exportWarn = '';
const showStatus = () => {
  footStatus.replaceChildren(...(exportWarn ? [el('span', { class: 'warn' }, exportWarn)] : []), ...(exportMsg ? [el('span', {}, exportMsg)] : []));
  footStatus.hidden = !exportWarn && !exportMsg;
};

// Force show merges detailed tiles, 4× more per zoom level out; past a road type's or label class's floor
// there would be too many, so it turns itself off and stays off until ticked again. True if it turned any off.
const forcedOff = new Map<ForcePath, string>(); // why each was turned off, for its info icon
const forceLabel = (p: ForcePath) => {
  const c = sections.flatMap((s) => s.controls).find((c) => (c.type === 'line' || c.type === 'labelClass') && c.path === p);
  return c?.type === 'line' || c?.type === 'labelClass' ? c.label : p;
};
function enforceForceFloors() {
  const z = map.getZoom();
  for (const p of FORCE_PATHS) if (forced(settings, p).force) forcedOff.delete(p);
  const off = FORCE_PATHS.filter((p) => forced(settings, p).force && z < forceFloor(settings, p));
  if (!off.length) return false;
  for (const p of off) {
    forced(settings, p).force = false;
    const floor = forceFloor(settings, p);
    forcedOff.set(p, `Turned off at zoom ${z.toFixed(1)}, since ${forceLabel(p).toLowerCase()} can only be forced from zoom ${floor} or closer. Click to zoom to ${floor}, then tick it again.`);
  }
  panel.refresh();
  return true;
}

const forceInfo = (p: ForcePath): ForceInfo => ({
  note: forceNote(p),
  off: () => (forced(settings, p).force ? null : (forcedOff.get(p) ?? null)),
  // Clicking the yellow icon fades it back, zooms to where Force show works and ticks it again once there
  // (ticked sooner, the zoom check would turn it straight back off).
  restore: () => {
    forcedOff.delete(p);
    panel.refresh();
    map.once('moveend', () => {
      forced(settings, p).force = true;
      panel.refresh();
      apply('style');
    });
    map.easeTo({ zoom: forceFloor(settings, p), duration: 600 });
  },
});
const forceNote = (p: ForcePath) => () => {
  const floor = forceFloor(settings, p);
  const near = forced(settings, p).force && map.getZoom() < floor + 1 ? ` The map is at ${map.getZoom().toFixed(1)}, close to that limit.` : '';
  return `Keeps them showing when zoomed out, from zoom-${forceDataZoom(settings, p)} data, whatever Min zoom says. Works down to zoom ${floor}; zooming out further turns it off.${near} Slower when zoomed out.`;
};

// Presets: Save writes to the preset last loaded or saved, or asks for a name.
const PRESET_KEY = 'map-art:preset';
let presetName = localStorage.getItem(PRESET_KEY) ?? '';
const setPreset = (name: string) => {
  presetName = name;
  localStorage.setItem(PRESET_KEY, name);
  syncSave();
};
function savePreset(name: string) {
  const presets = loadPresets();
  presets[name] = structuredClone(settings);
  savePresets(presets);
  setPreset(name);
  exportMsg = `Saved “${name}”`;
  showStatus();
}
function saveAs() {
  const name = prompt('Preset name', presetName || 'My map')?.trim();
  if (name) savePreset(name);
}
const jsonFile = el('input', { type: 'file', accept: '.json,application/json', hidden: '' }) as HTMLInputElement;
jsonFile.onchange = async () => {
  const f = jsonFile.files?.[0];
  if (!f) return;
  try {
    setSettings(JSON.parse(await f.text()));
    exportMsg = `Imported “${f.name}”`;
    showStatus();
  } catch {
    alert('Could not read that preset file.');
  }
  jsonFile.value = '';
};
const save = split(false, 'More save options', () => {
  const names = Object.keys(loadPresets()).sort();
  return [
    { label: 'Save as new preset…', run: saveAs },
    ...(names.length ? ['sep' as const, ...names.map((n): MenuItem => ({ label: `Load ${n}`, checked: n === presetName, run: () => (setSettings(loadPresets()[n]), setPreset(n)) }))] : []),
    'sep',
    { label: 'Download JSON', run: () => download(new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' }), 'map-preset.json') },
    'sep',
    {
      label: presetName ? `Delete “${presetName}”…` : 'Delete preset…',
      disabled: !presetName,
      run: () => {
        if (!confirm(`Delete preset “${presetName}”?`)) return;
        const presets = loadPresets();
        delete presets[presetName];
        savePresets(presets);
        setPreset('');
      },
    },
    {
      label: 'Reset all settings…',
      run: () => confirm(`Reset all settings to the ${settings.template} template?`) && setSettings({ ...structuredClone(templateDefaults(settings.template)), view: settings.view }),
    },
  ];
});
save.main.textContent = 'Save';
save.main.onclick = () => (presetName && loadPresets()[presetName] ? savePreset(presetName) : saveAs());
function syncSave() {
  save.main.title = presetName && loadPresets()[presetName] ? `Save to “${presetName}”` : 'Save as a new preset';
}
syncSave();
const importBtn = el('button', { type: 'button', class: 'foot-btn', title: 'Import a saved config (JSON)', 'aria-label': 'Import a saved config' }, materialIcon(MATERIAL.upload)) as HTMLButtonElement;
importBtn.onclick = () => jsonFile.click();

const FORMAT_IDS = Object.keys(FORMATS) as ExportFormat[];
const exp = split(true, 'Export format', () =>
  FORMAT_IDS.map((f) => ({
    label: FORMATS[f].label,
    checked: settings.export.format === f,
    run: () => {
      settings.export.format = f;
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
  exp.main.textContent = 'Export';
  exp.main.title = `Export as ${FORMATS[settings.export.format].label}`;
  exp.main.disabled = over || exporting;
  exportWarn = over ? `${width} × ${height} px is over this GPU’s ${maxDim} px limit; lower the size or DPI.` : '';
  showStatus();
}

exp.main.onclick = async () => {
  exporting = true;
  updateExportInfo();
  const f = frameRect();
  const t0 = performance.now();
  try {
    // Labels are fitted from what's on screen now, so the export matches Preview.
    const labels = settings.mode === 'original' ? undefined : await fitLabels(map, f, E());
    // The export map is centred on its area, which sits right of the panel, not on the stage centre the saved view holds.
    const layout = posterNow();
    const a = settings.mode === 'original' ? layout.poster : layout.map;
    const c = map.unproject([a.x + a.width / 2, a.y + a.height / 2]);
    const view = { ...settings.view, center: [c.lng, c.lat] as [number, number] };
    const blob = await renderPoster({ ...settings, view }, layout, (m) => ((exportMsg = m), showStatus()), labels);
    const { width, height } = exportPixels(settings);
    const e = { ...settings.export, ...posterSize(settings) };
    download(blob, `map-${e.width}x${e.height}${e.unit}-${e.dpi}dpi-${width}x${height}.${FORMATS[e.format].ext}`);
    exportMsg = `Done in ${((performance.now() - t0) / 1000).toFixed(1)} s (${(blob.size / 1e6).toFixed(1)} MB)`;
  } catch (err) {
    console.error(err);
    exportMsg = `Export failed. ${(err as Error).message}`;
  } finally {
    exporting = false;
    updateExportInfo();
  }
};

document.getElementById('panel-foot')!.append(footStatus, el('div', { class: 'foot-buttons' }, importBtn, save.wrap, exp.wrap), jsonFile);

function setSettings(next: Settings) {
  const known = !!TEMPLATES[(next as Partial<Settings>).template ?? ''];
  settings = withDefaults(next);
  if (!known) settings.template = closestTemplate(settings); // presets and files from before templates were recorded
  panel.refresh();
  syncTemplates();
  map.jumpTo({ center: settings.view.center, zoom: settings.view.zoom, bearing: settings.view.bearing });
  apply('all');
}

// --- custom controls ------------------------------------------------------------
// Applies a colour theme to the palette and every layer's colours. Like the templates, the default
// (the first theme) leads and the rest follow alphabetically.
function themeControl(): HTMLElement {
  const [first, ...rest] = Object.keys(THEMES);
  const names = [first, ...rest.sort((a, b) => a.localeCompare(b))];
  const sel = el('select', { 'aria-label': 'Theme' }, el('option', { value: '' }, 'Choose…'), ...names.map((k) => el('option', { value: k }, k))) as HTMLSelectElement;
  sel.onchange = () => {
    if (!sel.value) return;
    settings = applyTheme(settings, THEMES[sel.value]);
    sel.value = '';
    panel.refresh();
    apply('palette');
  };
  return row('Theme', null, selectBox(sel));
}

// Zooms about the frame centre, which sits right of the panel, so the preview stays centred where the stage centre would drift.
function zoomAroundFrame(zoom: number) {
  const f = frameRect();
  map.easeTo({ zoom, around: map.unproject([f.x + f.width / 2, f.y + f.height / 2]), duration: 0 });
}

function zoomControl(): HTMLElement {
  const { box, sync } = numberBox({ label: 'Map zoom', step: 0.1, places: 2, read: () => map.getZoom(), write: zoomAroundFrame, valid: (z) => z >= 0 && z <= 22 });
  map.on('zoom', sync);
  return row('Map zoom', null, box);
}

// What a newly added font can be used for, per section, in the section's own order. Every target takes a
// family: its Bold and Italic pick the face.
const POSTER_TEXTS: [string, string][] = [['title', 'Title'], ['subtitle', 'Subtitle'], ['credits', 'Credits'], ['date', 'Date']];
// The label classes in the Labels section, and whether each offers Force show.
const LABEL_CLASSES: [key: string, label: string, force: boolean][] = [
  ['capital', 'Capitals', false],
  ['city', 'Cities', true],
  ['town', 'Towns', true],
  ['village', 'Villages', true],
  ['suburb', 'Neighbourhoods', true],
  ['island', 'Islands', true],
  ['peak', 'Hills', true],
  ['water', 'Water bodies', true],
  ['street', 'Streets', false],
  ['poi', 'Places of interest', true],
];
const posterFontTargets = [{ label: 'Default', path: 'poster.style.font' }, ...POSTER_TEXTS.map(([k, label]) => ({ label, path: `poster.${k}.font` }))];
const labelFontTargets = [{ label: 'Default', path: 'labels.style.font' }, ...LABEL_CLASSES.map(([k, label]) => ({ label, path: `labels.${k}.font` }))];

// Names the last searched place, with a button to stop enlarging it.
function searchedInfo(): HTMLElement {
  const text = el('span');
  const clear = el('button', { type: 'button', class: 'link' }, 'Clear') as HTMLButtonElement;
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

// Add a font: the same picker closes Text and Labels, each offering its own texts.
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

/** The Text Default's font, style, size, letter spacing, case and curve (settings PosterLettering). */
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
  ],
};

/** A line of poster text's lettering: each value follows the Text Default (greyed) until set here. */
const lettering = (k: PosterTextKey, min: number, max: number, step: number): Control[] => {
  const p = `poster.${k}`, d = () => settings.poster.style;
  return [
    { type: 'font', path: p, fonts: families },
    { type: 'textStyle', path: p },
    { type: 'inherit', path: `${p}.size`, label: 'Size', min, max, step, unit: 'pt', fallback: () => d().size * TEXT_SIZE[k] },
    { type: 'inherit', path: `${p}.letterSpacing`, label: 'Letter spacing', min: 0, max: 1.5, step: 0.01, unit: 'em', fallback: () => d().letterSpacing },
    { type: 'textCase', path: p },
    { type: 'inherit', path: `${p}.curve`, label: 'Curve', min: -1, max: 1, step: 0.01, fallback: () => d().curve },
  ];
};

// Rotate's info icon turns yellow when the place would fill the map area clearly better the other way round.
const turnAdvice = () => {
  if (!placeOnly(settings)) return null;
  const up = fillFraction(settings, false), turned = fillFraction(settings, true);
  const t = settings.export.rotate;
  return { now: t ? turned : up, other: t ? up : turned, hot: (t ? up : turned) > (t ? turned : up) * 1.15 };
};
const pct = (v: number) => `${Math.round(v * 100)}%`;
const rotateHint: Hint = {
  hot: () => !!turnAdvice()?.hot,
  act: () => {
    settings.export.rotate = !settings.export.rotate;
    panel.refresh();
    apply('frame');
    fitPlace();
  },
  text: () => {
    const a = turnAdvice();
    if (!a) return 'Turns the poster sideways, swapping width and height. With Place only on, this turns yellow when the place would fill more of the map the other way.';
    const name = settings.labels.searchedName || 'The place';
    const way = settings.export.rotate ? 'upright' : 'rotated';
    return a.hot
      ? `${name} fills ${pct(a.now)} of the map; ${way}, it would fill ${pct(a.other)}. Click to turn the poster.`
      : `${name} fills ${pct(a.now)} of the map; ${way}, it would fill ${pct(a.other)}.`;
  },
};

// --- sections ---------------------------------------------------------------------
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
      { type: 'heading', text: 'Searched place' },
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
          { type: 'note', text: 'Leave empty for the default credit, which follows each project’s print guidelines. It names OpenStreetMap with its ODbL licence and the printed URL, and “© OpenMapTiles” with openmaptiles.org. A custom credit should keep those parts and stay legible (about 8 pt or larger).' },
          ...lettering('credits', 5, 60, 0.5),
          { type: 'range', path: 'poster.credits.offset', label: 'Gap below map', min: 0, max: 144, step: 1, unit: 'pt' },
        ],
      },
      {
        type: 'group',
        label: 'Date',
        show: 'poster.date.show',
        controls: [
          { type: 'text', path: 'poster.date.text', label: 'Text', placeholder: () => currentMonthYear() },
          ...lettering('date', 5, 60, 0.5),
          { type: 'range', path: 'poster.date.offset', label: 'Gap below map', min: 0, max: 144, step: 1, unit: 'pt' },
        ],
      },
      addFont(posterFontTargets),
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
      { type: 'toggle', path: 'water.inland', label: 'Lakes & rivers too' },
      { type: 'line', path: 'layers.waterway', label: 'Rivers & streams', extras: [{ type: 'toggle', path: 'layers.waterway.intermittent', label: 'Dash seasonal ones' }] },
      { type: 'heading', text: 'Engraved lines' },
      { type: 'toggle', path: 'water.enabled', label: 'Show lines' },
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
        extras: [{ type: 'toggle', path: 'layers.building.houses', label: 'Individual houses' }],
        note: () => {
          const b = settings.layers.building;
          const floor = b.houses ? 10 : 9;
          return (
            `Showing from zoom ${Math.max(floor, b.minzoom)}` +
            (b.minzoom < floor ? ` (Min zoom ${b.minzoom} is below the lowest supported, ${floor})` : '') +
            '. Houses only exist in zoom-14 data, and zoom 13 has merged blocks. Each zoom below that merges 4× more tiles, and zoom 10 already needs 256 per tile.'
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
      { type: 'line', path: 'layers.bridge', label: 'Bridge rules' },
      { type: 'line', path: 'layers.rail', label: 'Railways', force: forceInfo('layers.rail'), extras: [{ type: 'toggle', path: 'layers.rail.ties', label: 'Cross-ties' }] },
      { type: 'line', path: 'layers.ferry', label: 'Ferry routes', force: forceInfo('layers.ferry') },
      { type: 'line', path: 'layers.runway', label: 'Runways', extras: [{ type: 'toggle', path: 'layers.runway.taxiways', label: 'Taxiways' }] },
      { type: 'note', text: 'Residential streets start at zoom 12 in the map data. Service roads (school drives, parking aisles) and paths start at 13. More shows residential streets from zoom 8. All shows every road and path from zoom 10, slower when zoomed out. Then lower each type’s Min zoom and raise its Min width. Or tick Force show on one type to keep just it as you zoom out.' },
    ],
  },
  {
    group: STYLE,
    title: 'Borders',
    icon: ICONS.borders,
    controls: [
      { type: 'line', path: 'layers.boundary', label: 'National & state borders' },
      { type: 'line', path: 'layers.county', label: 'County lines' },
      { type: 'line', path: 'layers.town', label: 'Town & city lines' },
    ],
  },
  {
    group: STYLE,
    title: 'Labels',
    icon: ICONS.labels,
    controls: [
      { type: 'labelDefault', path: 'labels.style', fonts: families },
      ...LABEL_CLASSES.map(([k, label, force]): Control => ({ type: 'labelClass', path: `labels.${k}`, label, fonts: families, force: force ? forceInfo(`labels.${k}` as ForcePath) : undefined })),
      {
        type: 'group',
        label: 'Place-of-interest kinds',
        controls: [
          { type: 'toggle', path: 'labels.poiMarker', label: 'Dot marker' },
          ...(Object.keys(POI_GROUPS) as PoiGroup[]).map((g): Control => ({ type: 'toggle', path: `labels.poiGroups.${g}`, label: g[0].toUpperCase() + g.slice(1) })),
          { type: 'note', text: 'Place-of-interest names only exist in zoom-14 data. Set Label data to “all” under Placement, or tick Force show on Places of interest, to see them zoomed out.' },
        ],
      },
      {
        type: 'group',
        label: 'Placement',
        controls: [
          { type: 'select', path: 'labels.detail', label: 'Label data', options: DETAILS },
          { type: 'note', text: 'Standard shows what each zoom normally includes. More adds suburbs and hamlets at every zoom (from zoom 7). All adds every neighbourhood and place of interest (from zoom 10), slower when zoomed out. Then lower each label’s Min zoom.' },
          { type: 'range', path: 'labels.padding', label: 'Spacing', min: 0, max: 30, step: 0.5, unit: 'px' },
          { type: 'toggle', path: 'labels.allowOverlap', label: 'Allow overlaps' },
          { type: 'range', path: 'labels.framePadding', label: 'Edge padding', min: 0, max: 60, step: 1, unit: 'px' },
          { type: 'range', path: 'labels.maxShift', label: 'Max nudge', min: 0, max: 400, step: 5, unit: 'px' },
        ],
      },
      {
        type: 'group',
        label: 'Searched place',
        controls: [
          { type: 'custom', render: searchedInfo },
          { type: 'range', path: 'labels.searchedScale', label: 'Size', min: 0.5, max: 4, step: 0.05, unit: '×' },
        ],
      },
      { type: 'note', text: 'Each label follows Default until you change it there. Underline draws under every name except streets.' },
      addFont(labelFontTargets),
    ],
  },
];

const panel = new Panel(
  document.getElementById('panel-body')!,
  S,
  (path, kind) => {
    apply(kind);
    if (REFIT.test(path)) fitPlace();
  },
  () => templateDefaults(settings.template),
  E,
);
panel.build(sections);
syncTemplates();
syncModeUI();

apply('init');
