import type { StyleSpecification, LayerSpecification, ExpressionSpecification, FilterSpecification } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { POI_GROUPS, type Settings, type LabelClass, type LineStyle, type AreaStyle, type Dash, type PoiGroup } from '../settings';
import { rgb } from '../colors';
import { labelLook, transformFor, SMALL_CAPS, type LabelKey } from '../labels/style';
import { patternId } from './patterns';
import { mergedUrl, minMergedZoom, NATIVE_BUILDING_ZOOM, TILES_URL } from './tiles';
import type { Corners } from '../waterlines/render';

export const ORIGINAL_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const EMPTY_FC: FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Point labels that are redrawn from computed copies (fitted to the frame, curved, halos under text). */
export const POINT_LABEL_LAYERS = ['label-capital', 'label-city', 'label-town', 'label-water', 'label-village', 'label-island', 'label-suburb', 'label-peak', 'label-poi'];
/** Gap (ems) between a POI's dot and its label. */
export const POI_TEXT_GAP = 0.6;

export interface StyleExtras {
  /** ghost: MapLibre places the originals invisibly and `data` copies are drawn; fitted: only the copies (export). */
  labels: { mode: 'ghost' | 'fitted'; data: FeatureCollection };
  /** Water-lines raster with its corners (TL, TR, BR, BL). */
  water?: { url: string; coordinates: Corners };
}

const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']];
const SIZE_STOPS: [number, number][] = [[6, 0.55], [12, 1], [17, 1.5]];

/** JS twin of the label text-size ramp, for measuring labels. */
export function textSizeAt(size: number, zoom: number) {
  const z = Math.max(SIZE_STOPS[0][0], Math.min(SIZE_STOPS[SIZE_STOPS.length - 1][0], zoom));
  const i = Math.max(1, SIZE_STOPS.findIndex(([sz]) => sz >= z));
  const [[z0, f0], [z1, f1]] = [SIZE_STOPS[i - 1], SIZE_STOPS[i]];
  return size * (f0 + ((f1 - f0) * (z - z0)) / (z1 - z0));
}

// Exponential zoom ramp for line widths; minWidth floors every stop so thin roads stay visible.
const widths = (stops: [number, number][], mult: number, minWidth = 0) =>
  ['interpolate', ['exponential', 1.5], ['zoom'], ...stops.flatMap(([z, w]) => [z, Math.max(minWidth, w * mult)])] as ExpressionSpecification;

const vis = (show: boolean): 'visible' | 'none' => (show ? 'visible' : 'none');
const cls = (...classes: string[]): ExpressionSpecification => ['in', ['get', 'class'], ['literal', classes]];
const notTunnel: ExpressionSpecification = ['!=', ['get', 'brunnel'], 'tunnel'];
const isBridge: ExpressionSpecification = ['==', ['get', 'brunnel'], 'bridge'];
const isPolygon: ExpressionSpecification = ['==', ['geometry-type'], 'Polygon'];
const isLetter: ExpressionSpecification = ['has', '_char'];

// Fitted straight labels carry their text as runs _r0, _r1, … that alternate full size and small caps (labels/style.ts capRuns).
export const RUN_COUNT = 12;
const RUNS_FIELD = ['format', ...Array.from({ length: RUN_COUNT }, (_, i) => [['coalesce', ['get', `_r${i}`], ''], i % 2 ? { 'font-scale': SMALL_CAPS } : {}]).flat()];

// A per-letter label's size times its letter's _scale (small caps), inside the zoom ramp where there is one.
const SCALE: ExpressionSpecification = ['coalesce', ['get', '_scale'], 1];
const timesScale = (size: any): any =>
  Array.isArray(size) && size[0] === 'interpolate' ? [...size.slice(0, 3), ...size.slice(3).map((v: unknown, i: number) => (i % 2 ? ['*', v, SCALE] : v))] : ['*', size, SCALE];

// Dash arrays are in multiples of line width.
const DASH_ARRAYS: Record<Dash, number[] | undefined> = { solid: undefined, dashed: [4, 3], dotted: [0.1, 2.2], 'dash-dot': [4, 2, 0.1, 2] };
const dashPaint = (dash: Dash) => (DASH_ARRAYS[dash] ? { 'line-dasharray': DASH_ARRAYS[dash] } : {});

// Curved labels arrive as one point per letter (labels/fit.ts) with the glyph, rotation and spacing applied.
const LETTER_LAYOUT = {
  'text-field': ['get', '_char'],
  'text-rotate': ['get', '_rot'],
  'text-rotation-alignment': 'map',
  'text-letter-spacing': 0,
  'text-transform': 'none',
  'text-anchor': 'center',
};

// Road layers and label classes that Force show can keep drawn when zoomed out, each with the zoom from which
// its data is complete, measured over Boston: lower zooms leave it out or thin it. Capitals are in every zoom;
// street names are lines that merging would cut into pieces too short to carry a name.
const ROAD_DATA_ZOOM = { motorway: 9, major: 9, tertiary: 11, minor: 12, service: 13, path: 14, rail: 11, ferry: 11 };
const LABEL_DATA_ZOOM = { city: 10, town: 10, village: 12, suburb: 14, island: 12, peak: 13, water: 14, poi: 14 };
export type RoadForceKey = keyof typeof ROAD_DATA_ZOOM;
export type LabelForceKey = keyof typeof LABEL_DATA_ZOOM;
/** A forceable setting's path, e.g. layers.minor or labels.village. */
export type ForcePath = `layers.${RoadForceKey}` | `labels.${LabelForceKey}`;
export const FORCE_PATHS = [
  ...Object.keys(ROAD_DATA_ZOOM).map((k) => `layers.${k}`),
  ...Object.keys(LABEL_DATA_ZOOM).map((k) => `labels.${k}`),
] as ForcePath[];

/** The road style or label class at a force path. */
export function forced(s: Settings, p: ForcePath): LineStyle | LabelClass {
  const [group, k] = p.split('.');
  return group === 'labels' ? s.labels[k as LabelForceKey] : s.layers[k as RoadForceKey];
}
/** Tiles a forced type is merged from; driveways and parking aisles only exist at 14. */
export function forceDataZoom(s: Settings, p: ForcePath) {
  const [group, k] = p.split('.');
  if (group === 'labels') return LABEL_DATA_ZOOM[k as LabelForceKey];
  return k === 'service' && s.layers.service.driveways ? 14 : ROAD_DATA_ZOOM[k as RoadForceKey];
}
/** Lowest map zoom a forced type is drawn at; further out it would merge too many tiles. */
export const forceFloor = (s: Settings, p: ForcePath) => minMergedZoom(forceDataZoom(s, p));

export function buildStyle(s: Settings, extras: StyleExtras): StyleSpecification {
  const { palette: p, layers: L, labels: lb } = s;
  const layers: LayerSpecification[] = [];
  const sources: StyleSpecification['sources'] = {
    omt: { type: 'vector', url: TILES_URL },
    limits: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: s.target.limits } } },
  };
  const merged = (kind: 'buildings' | 'roads' | 'detail', zoom: number) => {
    const id = `${kind}-${zoom}`;
    sources[id] = { type: 'vector', tiles: [mergedUrl(kind, zoom)], minzoom: 0, maxzoom: 14 };
    return id;
  };

  // Polygon class: optional opaque paper base (hides tints under buildings), tint, pattern, border.
  const area = (id: string, sourceLayer: string, filter: FilterSpecification, a: AreaStyle, src = { source: 'omt', minzoom: a.minzoom }, outlineLayer = sourceLayer, opaque = false) => {
    const base = { ...src, ...(sourceLayer && { 'source-layer': sourceLayer }), filter };
    if (opaque) layers.push({ ...base, id: `${id}-base`, type: 'fill', layout: { visibility: vis(a.show) }, paint: { 'fill-color': p.paper } } as LayerSpecification);
    layers.push({ ...base, id, type: 'fill', layout: { visibility: vis(a.show && a.fillOpacity > 0) }, paint: { 'fill-color': a.fill, 'fill-opacity': a.fillOpacity } } as LayerSpecification);
    if (a.pattern !== 'none') {
      const pattern = patternId(a.pattern, a.patternColor, a.patternSpacing, a.patternWidth);
      layers.push({ ...base, id: `${id}-pattern`, type: 'fill', layout: { visibility: vis(a.show) }, paint: { 'fill-pattern': pattern, 'fill-opacity': a.patternOpacity } } as LayerSpecification);
    }
    layers.push({
      ...base,
      ...(outlineLayer && { 'source-layer': outlineLayer }),
      id: `${id}-outline`,
      type: 'line',
      layout: { visibility: vis(a.show && a.outline), 'line-join': 'round', 'line-cap': a.outlineDash === 'dotted' ? 'round' : 'butt' },
      paint: { 'line-color': a.outlineColor, 'line-opacity': a.outlineOpacity, 'line-width': a.outlineWidth, ...dashPaint(a.outlineDash) },
    } as LayerSpecification);
  };

  const line = (id: string, sourceLayer: string, filter: FilterSpecification, l: LineStyle, width: ExpressionSpecification, src = { source: 'omt', minzoom: l.minzoom }) =>
    layers.push({
      id,
      type: 'line',
      ...src,
      'source-layer': sourceLayer,
      filter,
      layout: { visibility: vis(l.show), 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': l.color, 'line-opacity': l.opacity, 'line-width': width, ...dashPaint(l.dash) },
    } as LayerSpecification);

  // --- areas (classes per docs/layer-framework.md) ---
  area('wood', 'landcover', cls('wood'), L.wood);
  area('grass', 'landcover', cls('grass', 'farmland'), L.grass);
  area('wetland', 'landcover', cls('wetland'), L.wetland);
  area('bare', 'landcover', cls('sand', 'rock', 'ice'), L.bare);
  area('landuse', 'landuse', cls('residential', 'suburb', 'neighbourhood', 'quarter'), L.landuse);
  area('industrial', 'landuse', cls('commercial', 'industrial', 'retail', 'railway', 'garages', 'quarry', 'dam', 'bus_station', 'military'), L.industrial);
  // Parks come from the park layer (protected areas) and from landuse=park.
  area('park', 'park', ['all'], L.park);
  area('park-landuse', 'landuse', cls('park'), L.park);
  area('cemetery', 'landuse', cls('cemetery'), L.cemetery);
  area('institution', 'landuse', cls('school', 'university', 'college', 'kindergarten', 'hospital', 'library'), L.institution);
  area('recreation', 'landuse', cls('pitch', 'playground', 'track', 'stadium', 'recreation_ground', 'theme_park', 'zoo'), L.recreation);
  area('airport', 'aeroway', ['all', isPolygon, cls('aerodrome', 'apron', 'runway', 'taxiway', 'helipad')], L.airport);
  // The searched place's own boundary, tinted like the reference's corporate limits.
  area('limits', '', ['all'], L.limits, { source: 'limits', minzoom: L.limits.minzoom });

  // Water (paper, tint and engraved lines) is a worker-computed raster above the tints, so nothing tints it.
  if (extras.water) {
    sources.waterlines = { type: 'image', ...extras.water };
    layers.push({ id: 'waterlines', type: 'raster', source: 'waterlines', paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' } });
  }

  // Piers, wharves and bridge decks sit on the water, on a paper base that hides the water lines.
  const pr = L.pier;
  area('pier', 'transportation', ['all', isPolygon, cls('pier', 'bridge')], pr, undefined, undefined, true);
  line('pier-line', 'transportation', ['all', ['==', ['geometry-type'], 'LineString'], cls('pier')], { ...pr, color: pr.outline ? pr.outlineColor : pr.fill, opacity: 1, width: 1, dash: 'solid', minWidth: 0, force: false }, widths([[13, 0.5], [16, 2], [18, 5]], 1));

  const wl = L.waterway;
  const ww = wl.width;
  const riverStops = [[8, 0.5, 0.1], [14, 1.6, 0.6], [18, 4, 1.5]].flatMap(([z, river, other]) => [z, ['match', ['get', 'class'], 'river', river * ww, other * ww]]);
  const riverWidth = ['interpolate', ['exponential', 1.5], ['zoom'], ...riverStops] as ExpressionSpecification;
  const isIntermittent: ExpressionSpecification = ['==', ['get', 'intermittent'], 1];
  const waterways: FilterSpecification = ['all', cls('river', 'canal', 'stream'), notTunnel];
  // Seasonal streams are dashed, the blue-line convention for water that comes and goes.
  line('waterway', 'waterway', wl.intermittent ? [...waterways, ['!', isIntermittent]] : waterways, wl, riverWidth);
  line('waterway-intermittent', 'waterway', [...waterways, isIntermittent], { ...wl, show: wl.show && wl.intermittent, dash: 'dashed' }, riverWidth);

  const rw = L.runway;
  const aeroLine = (c: string): FilterSpecification => ['all', ['==', ['geometry-type'], 'LineString'], cls(c)];
  line('runway', 'aeroway', aeroLine('runway'), rw, widths([[10, 1], [13, 4], [16, 25], [18, 60]], rw.width, rw.minWidth));
  line('taxiway', 'aeroway', aeroLine('taxiway'), { ...rw, show: rw.show && rw.taxiways, opacity: rw.opacity * 0.8 }, widths([[12, 0.4], [14, 1.5], [18, 10]], rw.width, rw.minWidth / 2), { source: 'omt', minzoom: Math.max(12, rw.minzoom) });

  // Individual houses only exist in zoom-14 data; below the data's zoom, buildings come from merged tiles.
  const b = L.building;
  const bZoom = b.houses ? 14 : NATIVE_BUILDING_ZOOM;
  const lowZoomBuildings = b.minzoom < bZoom;
  area(
    'building',
    'building',
    ['all'],
    b,
    lowZoomBuildings ? { source: merged('buildings', bZoom), minzoom: Math.max(minMergedZoom(bZoom), b.minzoom) } : { source: 'omt', minzoom: b.minzoom },
    lowZoomBuildings ? 'building_outline' : 'building',
    true,
  );

  // Boundaries by admin level: national and state (2–4), county (5–6), town and city (7–8).
  const boundary = (id: 'boundary' | 'county' | 'town', min: number, max: number) =>
    line(id, 'boundary', ['all', ['>=', ['get', 'admin_level'], min], ['<=', ['get', 'admin_level'], max], ['!=', ['get', 'maritime'], 1]], L[id], L[id].width as unknown as ExpressionSpecification);
  boundary('boundary', 2, 4);
  boundary('county', 5, 6);
  boundary('town', 7, 8);

  // --- roads (optionally merged from detailed tiles so small roads show zoomed out) ---
  const roadZoom = { standard: 0, more: 12, all: 14 }[L.roadDetail];
  const roadSource = roadZoom ? merged('roads', roadZoom) : 'omt';
  // A forced type draws from merged tiles of the zoom its data is complete at, ignoring its Min zoom.
  const roadSrc = (k: RoadForceKey, floor = 0) => {
    const l = L[k];
    if (l.force) return { source: merged('roads', forceDataZoom(s, `layers.${k}`)), minzoom: Math.max(floor, forceFloor(s, `layers.${k}`)) };
    return { source: roadSource, minzoom: Math.max(l.minzoom, floor, roadZoom ? minMergedZoom(roadZoom) : 0) };
  };
  const roads = (...c: string[]): FilterSpecification => ['all', cls(...c), notTunnel];
  // Bridges: a thin rule either side of the road, as engravers drew them, using the road's width as the gap.
  const B = L.bridge;
  const bridgeRules = (id: RoadForceKey, filter: FilterSpecification, l: LineStyle, gap: ExpressionSpecification) =>
    layers.push({
      id: `${id}-bridge`,
      type: 'line',
      ...roadSrc(id, B.minzoom),
      'source-layer': 'transportation',
      filter: ['all', filter, isBridge],
      layout: { visibility: vis(l.show && B.show), 'line-join': 'round' },
      paint: { 'line-color': B.color, 'line-opacity': B.opacity, 'line-width': Math.max(B.minWidth, B.width), 'line-gap-width': gap, ...dashPaint(B.dash) },
    } as LayerSpecification);
  const road = (id: RoadForceKey, c: string[], l: LineStyle, stops: [number, number][], filter = roads(...c)) => {
    const width = widths(stops, l.width, l.minWidth);
    line(id, 'transportation', filter, l, width, roadSrc(id));
    bridgeRules(id, filter, l, width);
  };
  road('path', ['path', 'track'], L.path, [[13, 0.3], [18, 1]]);
  const noDriveways: ExpressionSpecification = ['!', ['in', ['coalesce', ['get', 'service'], ''], ['literal', ['driveway', 'parking_aisle']]]];
  road('service', ['service'], L.service, [[12, 0.12], [14, 0.35], [18, 1.6]], L.service.driveways ? roads('service') : ['all', cls('service'), notTunnel, noDriveways]);
  road('minor', ['minor'], L.minor, [[11, 0.15], [14, 0.5], [18, 2.2]]);
  road('tertiary', ['tertiary'], L.tertiary, [[8, 0.3], [12, 0.8], [18, 4]]);
  road('major', ['primary', 'secondary'], L.major, [[8, 0.3], [12, 0.8], [18, 4]]);

  // Ferry routes: dashed lines across the water, like the reference's ship channels.
  line('ferry', 'transportation', cls('ferry'), L.ferry, widths([[9, 0.4], [14, 0.8], [18, 1.5]], L.ferry.width, L.ferry.minWidth), roadSrc('ferry'));

  // Highways: dark casing with a paper core, like the double-ruled turnpikes of old maps.
  const mw = L.motorway;
  road('motorway', ['motorway', 'trunk'], mw, mw.double ? [[6, 0.6], [12, 2.6], [18, 10]] : [[6, 0.5], [12, 1.4], [18, 5]]);
  layers.push({
    id: 'motorway-core',
    type: 'line',
    ...roadSrc('motorway', 9),
    'source-layer': 'transportation',
    filter: roads('motorway', 'trunk'),
    layout: { visibility: vis(mw.show && mw.double), 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': p.paper, 'line-width': widths([[9, 0.6], [12, 1.4], [18, 7]], mw.width) },
  });

  // Railways: thin line plus cross-ties drawn as a wide, short-dashed line.
  const rail = L.rail;
  const railFilter: FilterSpecification = ['all', cls('rail', 'transit'), notTunnel, ['!', ['has', 'service']]];
  line('rail', 'transportation', railFilter, rail, widths([[8, 0.4], [14, 0.9], [18, 1.6]], rail.width, rail.minWidth), roadSrc('rail'));
  bridgeRules('rail', railFilter, rail, rail.ties ? widths([[10, 2], [14, 3.5], [18, 7]], rail.width) : widths([[8, 0.4], [14, 0.9], [18, 1.6]], rail.width, rail.minWidth));
  layers.push({
    id: 'rail-ties',
    type: 'line',
    ...roadSrc('rail', 10),
    'source-layer': 'transportation',
    filter: railFilter,
    layout: { visibility: vis(rail.show && rail.ties), 'line-join': 'round' },
    paint: { 'line-color': rail.color, 'line-opacity': rail.opacity, 'line-width': widths([[10, 2], [14, 3.5], [18, 7]], rail.width), 'line-dasharray': [0.15, 2.5] },
  });

  // --- labels ---
  const look = (k: LabelKey) => labelLook(s, k);
  // Each class has its own halo (labels/style.ts); a label layer's id is label-<class>.
  const haloPaint = (k: LabelKey) => {
    const h = look(k).halo;
    const [hr, hg, hb] = rgb(h.color);
    return { 'text-halo-color': `rgba(${hr}, ${hg}, ${hb}, ${h.opacity})`, 'text-halo-width': h.width, 'text-halo-blur': h.blur };
  };
  const density = { 'text-padding': lb.padding, 'text-allow-overlap': lb.allowOverlap };

  // The last searched place is drawn larger and placed first, so other labels give way.
  const searched = lb.searchedName.trim().toLowerCase();
  const isSearched: ExpressionSpecification = ['==', ['downcase', ['to-string', NAME]], searched];
  const scaled = (v: number | ExpressionSpecification) => (searched ? (['*', v, ['case', isSearched, lb.searchedScale, 1]] as ExpressionSpecification) : v);
  const textSize = (size: number) => ['interpolate', ['linear'], ['zoom'], ...SIZE_STOPS.flatMap(([z, f]) => [z, scaled(size * f)])] as ExpressionSpecification;
  const rank: ExpressionSpecification = ['coalesce', ['get', 'rank'], 99];
  const sortKey: ExpressionSpecification = searched ? ['case', isSearched, -1, rank] : rank;

  // Label data: each zoom's own tiles, or names merged from detailed tiles so small places show zoomed out.
  const detailZoom = { standard: 0, more: 11, all: 14 }[lb.detail];
  const detailSource = detailZoom ? merged('detail', detailZoom) : 'omt';
  // A forced class reads merged tiles of the zoom its names are complete at, ignoring its Min zoom.
  // Water and hill names aren't in the Label data merge, so unforced they come straight from the tiles.
  const labelSrc = (k: LabelForceKey | 'capital', native = false) => {
    const c = lb[k];
    if (k !== 'capital' && c.force) return { source: merged('detail', forceDataZoom(s, `labels.${k}`)), minzoom: forceFloor(s, `labels.${k}`) };
    if (native) return { source: 'omt', minzoom: c.minzoom };
    return { source: detailSource, minzoom: Math.max(c.minzoom, detailZoom ? minMergedZoom(detailZoom) : 0) };
  };

  const symbol = (id: string, src: object, sourceLayer: string, filter: FilterSpecification, show: boolean, font: string, layout: object, color = p.label) =>
    layers.push({
      id,
      type: 'symbol',
      ...src,
      'source-layer': sourceLayer,
      filter,
      layout: { visibility: vis(show), 'text-field': NAME, 'text-font': [font], ...density, ...layout },
      paint: { 'text-color': color, ...haloPaint(id.replace('label-', '') as LabelKey) },
    } as LayerSpecification);

  // Street names are drawn by MapLibre itself, so their small caps enlarge only the first letter, and they can't be underlined.
  const st = look('street');
  symbol('label-street', { source: 'omt', minzoom: lb.street.minzoom }, 'transportation_name', cls('primary', 'secondary', 'tertiary', 'minor', 'trunk'), lb.street.show, st.font, {
    ...(st.case === 'small' ? { 'text-field': ['format', ['slice', NAME, 0, 1], {}, ['slice', NAME, 1], { 'font-scale': SMALL_CAPS }] } : {}),
    'symbol-placement': 'line',
    'text-size': textSize(st.size),
    'text-letter-spacing': st.spacing,
    'text-transform': transformFor(st.case),
    'text-max-angle': 30,
  });

  const poiClasses = (Object.keys(POI_GROUPS) as PoiGroup[]).filter((g) => lb.poiGroups[g]).flatMap((g) => [...POI_GROUPS[g]]);
  const poiFilter: ExpressionSpecification = ['all', ['in', ['get', 'class'], ['literal', poiClasses]], ['has', 'name']];
  const poiShow = lb.poi.show && poiClasses.length > 0;
  layers.push({
    id: 'poi-marker',
    type: 'circle',
    ...labelSrc('poi'),
    'source-layer': 'poi',
    filter: poiFilter,
    layout: { visibility: vis(poiShow && lb.poiMarker) },
    paint: { 'circle-color': p.label, 'circle-radius': Math.max(1, look('poi').size * 0.18), 'circle-stroke-color': p.halo, 'circle-stroke-width': 0.8 },
  } as LayerSpecification);
  symbol('label-poi', labelSrc('poi'), 'poi', poiFilter, poiShow, look('poi').font, {
    'text-size': textSize(look('poi').size),
    'text-letter-spacing': look('poi').spacing,
    'text-transform': transformFor(look('poi').case),
    'text-max-width': 8,
    'symbol-sort-key': sortKey,
    ...(lb.poiMarker ? { 'text-anchor': 'left', 'text-offset': [POI_TEXT_GAP, 0] } : {}),
  });

  symbol('label-water', labelSrc('water', true), 'water_name', ['all'], lb.water.show, look('water').font, {
    'text-size': scaled(['match', ['get', 'class'], ['ocean', 'sea'], look('water').size * 1.4, ['bay', 'strait'], look('water').size * 1.15, look('water').size]),
    'text-letter-spacing': look('water').spacing,
    'text-transform': transformFor(look('water').case),
    'text-max-width': 8,
    'symbol-sort-key': sortKey,
  }, p.waterLabel);

  const place = (id: string, filter: ExpressionSpecification, k: LabelForceKey | 'capital') =>
    symbol(id, labelSrc(k), 'place', filter, lb[k].show, look(k).font, {
      'text-size': textSize(look(k).size),
      'text-letter-spacing': look(k).spacing,
      'text-transform': transformFor(look(k).case),
      'text-max-width': 10,
      'symbol-sort-key': sortKey,
    });
  // Hills: mixed-case italic like the reference's "Corey's Hill"; mountain_peak isn't in the merged label data.
  symbol('label-peak', labelSrc('peak', true), 'mountain_peak', ['all', cls('peak', 'volcano', 'saddle', 'ridge', 'cliff'), ['has', 'name']], lb.peak.show, look('peak').font, {
    'text-size': textSize(look('peak').size),
    'text-letter-spacing': look('peak').spacing,
    'text-transform': transformFor(look('peak').case),
    'text-max-width': 8,
    'symbol-sort-key': sortKey,
  });

  // OpenMapTiles marks national (2) and state/provincial (3–4) capitals.
  const isCapital: ExpressionSpecification = ['in', ['get', 'capital'], ['literal', [2, 3, 4]]];
  place('label-island', cls('island'), 'island');
  place('label-suburb', cls('suburb', 'borough', 'neighbourhood', 'quarter'), 'suburb');
  place('label-village', cls('village', 'hamlet'), 'village');
  place('label-town', cls('town'), 'town');
  place('label-city', ['all', cls('city'), ['!', isCapital]], 'city');
  place('label-capital', ['all', cls('city'), isCapital], 'capital');

  // Point labels are drawn from `data` copies, all halos before all text, so no halo covers another label's text.
  sources.fitted = { type: 'geojson', data: extras.labels.data };
  const halos: LayerSpecification[] = [];
  const texts: LayerSpecification[] = [];
  for (const id of POINT_LABEL_LAYERS) {
    const orig = layers.find((l) => l.id === id) as Extract<LayerSpecification, { type: 'symbol' }>;
    const straight: any = { ...structuredClone(orig), id: `${id}-fit`, source: 'fitted', filter: ['all', ['==', ['get', '_layer'], id], ['!', isLetter]] };
    delete straight['source-layer'];
    delete straight.minzoom;
    straight.layout = { ...straight.layout, 'text-allow-overlap': true, 'text-ignore-placement': true };
    const curved: any = { ...structuredClone(straight), id: `${id}-fit-curve`, filter: ['all', ['==', ['get', '_layer'], id], isLetter] };
    curved.layout = { ...curved.layout, ...LETTER_LAYOUT, 'text-size': timesScale(curved.layout['text-size']) };
    // Fitted text arrives already cased, in runs that alternate full size and small caps.
    straight.layout = { ...straight.layout, 'text-field': RUNS_FIELD, 'text-transform': 'none' };
    // A sort key makes MapLibre drop per-letter symbols entirely.
    delete curved.layout['symbol-sort-key'];
    delete curved.layout['text-max-width'];
    for (const c of [straight, curved]) {
      // The halo pass fills the letters with the halo colour too, so no seam shows between halo ring and text.
      halos.push({ ...structuredClone(c), id: `${c.id}-halo`, paint: { ...c.paint, 'text-color': c.paint['text-halo-color'] } });
      texts.push({ ...c, paint: { ...c.paint, 'text-halo-width': 0 } });
    }
    if (extras.labels.mode === 'ghost') orig.paint = { ...orig.paint, 'text-opacity': 0 };
    else orig.layout = { ...orig.layout, visibility: 'none' };
  }
  // Underlines come from labels/fit.ts as lines, in the label's colour over a halo of its own.
  const underline = {
    id: 'label-underline',
    type: 'line',
    source: 'fitted',
    filter: ['==', ['get', '_layer'], 'underline'],
    paint: { 'line-color': ['case', ['==', ['get', '_of'], 'label-water'], p.waterLabel, p.label], 'line-width': ['get', '_w'] },
  } as LayerSpecification;
  const perLabel = (f: (k: LabelKey) => unknown, fallback: unknown) => ['match', ['get', '_of'], ...POINT_LABEL_LAYERS.flatMap((id) => [id, f(id.replace('label-', '') as LabelKey)]), fallback];
  halos.push({
    ...(underline as object),
    id: 'label-underline-halo',
    paint: {
      'line-color': perLabel((k) => haloPaint(k)['text-halo-color'], 'rgba(0, 0, 0, 0)'),
      'line-width': ['+', ['get', '_w'], perLabel((k) => look(k).halo.width * 2, 0)],
      'line-blur': perLabel((k) => look(k).halo.blur, 0),
    },
  } as unknown as LayerSpecification);
  layers.push(...halos, underline, ...texts);

  // No glyph server: MapLibre draws glyphs from the web fonts in fonts.ts, at double resolution.
  return { version: 8, sources, layers };
}

/** Water-only style for the hidden mask map: water white, everything else black. */
export function buildMaskStyle(s: Settings): StyleSpecification {
  return {
    version: 8,
    sources: { omt: { type: 'vector', url: TILES_URL } },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#000' } },
      {
        id: 'water',
        type: 'fill',
        source: 'omt',
        'source-layer': 'water',
        filter: ['all', cls(...(s.water.inland ? ['ocean', 'lake', 'river', 'pond', 'dock'] : ['ocean'])), notTunnel],
        paint: { 'fill-color': '#fff' },
      },
    ],
  };
}
