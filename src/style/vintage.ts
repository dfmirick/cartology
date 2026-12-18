import type { ExpressionSpecification, FilterSpecification, LayerSpecification, StyleSpecification, SymbolLayerSpecification } from 'maplibre-gl';
import type { FeatureCollection } from 'geojson';
import { POI_GROUPS, type AreaStyle, type Dash, type Detail, type LineStyle, type PoiGroup, type Settings } from '../settings';
import { rgb } from '../colors';
import { labelLook, transformFor, SMALL_CAPS, type LabelKey, type LabelLook } from '../labels/style';
import { patternId } from './patterns';
import { mergedUrl, minMergedZoom, MAX_TILE_ZOOM, NATIVE_BUILDING_ZOOM, TILES_URL, type MergedKind } from './tiles';
import type { Corners } from '../waterlines/render';

export interface StyleExtras {
  labels: { mode: 'ghost' | 'fitted'; data: FeatureCollection };
  water?: { url: string; coordinates: Corners };
}

const ROAD_DATA_ZOOM = { motorway: 9, major: 9, tertiary: 11, minor: 12, service: 13, path: 14, rail: 11, ferry: 11 };
const LABEL_DATA_ZOOM = { city: 10, town: 10, village: 12, suburb: 14, island: 12, peak: 13, water: 14, street: 14, poi: 14 };

const RUNWAY_DATA_ZOOM = 10;
const BORDER_DATA_ZOOM = { county: 9, town: 11 };

type RoadForceKey = keyof typeof ROAD_DATA_ZOOM;
type LabelForceKey = keyof typeof LABEL_DATA_ZOOM;
type BorderForceKey = keyof typeof BORDER_DATA_ZOOM;
export type FloorPath = `layers.${RoadForceKey | BorderForceKey | 'building' | 'runway'}` | `labels.${LabelForceKey}`;
export type ForcePath = FloorPath | 'layers.bridge' | 'layers.boundary';

type LayerSource = { source: string; minzoom: number };
type LineLook = Pick<LineStyle, 'show' | 'color' | 'opacity' | 'dash' | 'minzoom'>;
type SymbolLayout = NonNullable<SymbolLayerSpecification['layout']>;
type SymbolPaint = NonNullable<SymbolLayerSpecification['paint']>;
type LabelLayer = SymbolLayerSpecification & { layout: SymbolLayout; paint: SymbolPaint };
interface Draft {
  s: Settings;
  sources: StyleSpecification['sources'];
  layers: LayerSpecification[];
}

export const ORIGINAL_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const EMPTY_FC: FeatureCollection = { type: 'FeatureCollection', features: [] };
export const POINT_LABEL_LAYERS = ['label-capital', 'label-city', 'label-town', 'label-water', 'label-village', 'label-island', 'label-suburb', 'label-peak', 'label-poi'];
export const STREET_LABEL_LAYER = 'label-street';
export const fitsStreets = (s: Settings) => {
  const look = labelLook(s, 'street');
  return s.labels.street.show && (look.underline || look.box.shape !== 'none');
};
const fittedLabelLayers = (s: Settings) => (fitsStreets(s) ? [...POINT_LABEL_LAYERS, STREET_LABEL_LAYER] : POINT_LABEL_LAYERS);
export const POI_TEXT_GAP = 0.6;
export const RUN_COUNT = 12;
export const FORCE_PATHS = [
  'layers.building',
  'layers.runway',
  ...Object.keys(BORDER_DATA_ZOOM).map((k) => `layers.${k}`),
  ...Object.keys(ROAD_DATA_ZOOM).map((k) => `layers.${k}`),
  ...Object.keys(LABEL_DATA_ZOOM).map((k) => `labels.${k}`),
] as FloorPath[];

const ROAD_DETAIL_ZOOM: Record<Detail, number> = { standard: 0, more: 12, all: 14 };
const LABEL_DETAIL_ZOOM: Record<Detail, number> = { standard: 0, more: 11, all: 14 };
const UNMERGED_LABELS: LabelKey[] = ['water', 'peak'];
const TEXT_MAX_WIDTH: Partial<Record<LabelKey, number>> = { poi: 8, peak: 8, water: 8 };
const WATER_SIZE: [string[], number][] = [[['ocean', 'sea'], 1.4], [['bay', 'strait'], 1.15]];
const TEXT_SIZE_STOPS: [number, number][] = [[6, 0.55], [12, 1], [17, 1.5]];
const DASH_ARRAYS: Partial<Record<Dash, number[]>> = { dashed: [4, 3], dotted: [0.1, 2.2], 'dash-dot': [4, 2, 0.1, 2] };

const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']];
const notTunnel: ExpressionSpecification = ['!=', ['get', 'brunnel'], 'tunnel'];
const isBridge: ExpressionSpecification = ['==', ['get', 'brunnel'], 'bridge'];
const isPolygon: ExpressionSpecification = ['==', ['geometry-type'], 'Polygon'];
const isLine: ExpressionSpecification = ['==', ['geometry-type'], 'LineString'];
const isLetter: ExpressionSpecification = ['has', '_char'];
const LETTER_SCALE: ExpressionSpecification = ['coalesce', ['get', '_scale'], 1];
const RUNS_FIELD = ['format', ...Array.from({ length: RUN_COUNT }, (_, i) => [['coalesce', ['get', `_r${i}`], ''], i % 2 ? { 'font-scale': SMALL_CAPS } : {}]).flat()] as ExpressionSpecification;
const LETTER_LAYOUT: SymbolLayout = {
  'text-field': ['get', '_char'],
  'text-rotate': ['get', '_rot'],
  'text-rotation-alignment': 'map',
  'text-letter-spacing': 0,
  'text-transform': 'none',
  'text-anchor': 'center',
};

export function textSizeAt(size: number, zoom: number) {
  const z = Math.max(TEXT_SIZE_STOPS[0][0], Math.min(TEXT_SIZE_STOPS[TEXT_SIZE_STOPS.length - 1][0], zoom));
  const i = Math.max(1, TEXT_SIZE_STOPS.findIndex(([stop]) => stop >= z));
  const [z0, f0] = TEXT_SIZE_STOPS[i - 1];
  const [z1, f1] = TEXT_SIZE_STOPS[i];
  return size * (f0 + ((f1 - f0) * (z - z0)) / (z1 - z0));
}

export const textMaxWidth = (k: LabelKey) => TEXT_MAX_WIDTH[k] ?? 10;

export const waterSizeFactor = (waterClass: string) => WATER_SIZE.find(([classes]) => classes.includes(waterClass))?.[1] ?? 1;

export const labelKeyOf = (layerId: string) => layerId.replace('label-', '') as LabelKey;

export function forced(s: Settings, p: ForcePath): { force: boolean } {
  const [group, k] = p.split('.');
  return group === 'labels' ? s.labels[k as LabelForceKey] : s.layers[k as RoadForceKey | BorderForceKey | 'building' | 'runway' | 'bridge' | 'boundary'];
}

const buildingDataZoom = (s: Settings) => (s.layers.building.houses ? MAX_TILE_ZOOM : NATIVE_BUILDING_ZOOM);

export function forceDataZoom(s: Settings, p: FloorPath) {
  const [group, k] = p.split('.');
  if (group === 'labels') return LABEL_DATA_ZOOM[k as LabelForceKey];
  if (k === 'building') return buildingDataZoom(s);
  if (k === 'runway') return RUNWAY_DATA_ZOOM;
  if (k in BORDER_DATA_ZOOM) return BORDER_DATA_ZOOM[k as BorderForceKey];
  return k === 'service' && s.layers.service.driveways ? MAX_TILE_ZOOM : ROAD_DATA_ZOOM[k as RoadForceKey];
}

export const forceFloor = (s: Settings, p: FloorPath) => minMergedZoom(forceDataZoom(s, p));

const dataStart = (dataZoom: number, detailZoom: number) => (detailZoom >= dataZoom ? minMergedZoom(detailZoom) : dataZoom);

export function unforcedZoom(s: Settings, p: ForcePath) {
  const [group, k] = p.split('.');
  if (group === 'layers') {
    if (k === 'building') return Math.max(minMergedZoom(buildingDataZoom(s)), s.layers.building.minzoom);
    if (k === 'bridge' || k === 'boundary') return s.layers[k].minzoom;
    if (k in BORDER_DATA_ZOOM) return Math.max(s.layers[k as BorderForceKey].minzoom, BORDER_DATA_ZOOM[k as BorderForceKey]);
    if (k === 'runway') return Math.max(s.layers.runway.minzoom, RUNWAY_DATA_ZOOM);
    const key = k as RoadForceKey;
    return Math.max(s.layers[key].minzoom, dataStart(ROAD_DATA_ZOOM[key], ROAD_DETAIL_ZOOM[s.layers.roadDetail]));
  }
  const key = k as LabelForceKey;
  const detailZoom = key === 'street' || UNMERGED_LABELS.includes(key) ? 0 : LABEL_DETAIL_ZOOM[s.labels.detail];
  return Math.max(s.labels[key].minzoom, dataStart(LABEL_DATA_ZOOM[key], detailZoom));
}

const visibleIf = (show: boolean): 'visible' | 'none' => (show ? 'visible' : 'none');

const cls = (...classes: string[]): ExpressionSpecification => ['in', ['get', 'class'], ['literal', classes]];

const match = (input: ExpressionSpecification, cases: unknown[], fallback: unknown) => ['match', input, ...cases, fallback] as unknown as ExpressionSpecification;

const widths = (stops: [number, number][], mult: number, minWidth = 0) =>
  ['interpolate', ['exponential', 1.5], ['zoom'], ...stops.flatMap(([z, w]) => [z, Math.max(minWidth, w * mult)])] as ExpressionSpecification;

const dashPaint = (dash: Dash) => (DASH_ARRAYS[dash] ? { 'line-dasharray': DASH_ARRAYS[dash] } : {});

const timesLetterScale = (size: ExpressionSpecification) =>
  (size[0] === 'interpolate' ? [...size.slice(0, 3), ...size.slice(3).map((v, i) => (i % 2 ? ['*', v, LETTER_SCALE] : v))] : ['*', size, LETTER_SCALE]) as ExpressionSpecification;

function haloColor({ color, opacity }: LabelLook['halo']) {
  const [r, g, b] = rgb(color);
  return `rgba(${r}, ${g}, ${b}, ${opacity})`;
}

function mergedSource({ sources }: Draft, kind: MergedKind, zoom: number) {
  const id = `${kind}-${zoom}`;
  sources[id] = { type: 'vector', tiles: [mergedUrl(kind, zoom)], minzoom: 0, maxzoom: MAX_TILE_ZOOM };
  return id;
}

function addArea(
  { s, layers }: Draft,
  id: string,
  sourceLayer: string,
  filter: FilterSpecification,
  a: AreaStyle,
  { src = { source: 'omt', minzoom: a.minzoom }, outlineLayer = sourceLayer, opaque = false }: { src?: LayerSource; outlineLayer?: string; opaque?: boolean } = {},
) {
  const base = { ...src, ...(sourceLayer && { 'source-layer': sourceLayer }), filter };
  if (opaque) layers.push({ ...base, id: `${id}-base`, type: 'fill', layout: { visibility: visibleIf(a.show) }, paint: { 'fill-color': s.palette.paper } });
  layers.push({ ...base, id, type: 'fill', layout: { visibility: visibleIf(a.show && a.fillOpacity > 0) }, paint: { 'fill-color': a.fill, 'fill-opacity': a.fillOpacity } });
  if (a.pattern !== 'none') {
    const pattern = patternId(a.pattern, a.patternColor, a.patternSpacing, a.patternWidth);
    layers.push({ ...base, id: `${id}-pattern`, type: 'fill', layout: { visibility: visibleIf(a.show) }, paint: { 'fill-pattern': pattern, 'fill-opacity': a.patternOpacity } });
  }
  layers.push({
    ...base,
    ...(outlineLayer && { 'source-layer': outlineLayer }),
    id: `${id}-outline`,
    type: 'line',
    layout: { visibility: visibleIf(a.show && a.outline), 'line-join': 'round', 'line-cap': a.outlineDash === 'dotted' ? 'round' : 'butt' },
    paint: { 'line-color': a.outlineColor, 'line-opacity': a.outlineOpacity, 'line-width': a.outlineWidth, ...dashPaint(a.outlineDash) },
  });
}

function addLine({ layers }: Draft, id: string, sourceLayer: string, filter: FilterSpecification, l: LineLook, width: number | ExpressionSpecification, src: LayerSource = { source: 'omt', minzoom: l.minzoom }) {
  layers.push({
    id,
    type: 'line',
    ...src,
    'source-layer': sourceLayer,
    filter,
    layout: { visibility: visibleIf(l.show), 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': l.color, 'line-opacity': l.opacity, 'line-width': width, ...dashPaint(l.dash) },
  });
}

function addAreas(d: Draft) {
  const { wood, grass, wetland, bare, landuse, industrial, park, cemetery, institution, recreation, airport, limits } = d.s.layers;
  addArea(d, 'wood', 'landcover', cls('wood'), wood);
  addArea(d, 'grass', 'landcover', cls('grass', 'farmland'), grass);
  addArea(d, 'wetland', 'landcover', cls('wetland'), wetland);
  addArea(d, 'bare', 'landcover', cls('sand', 'rock', 'ice'), bare);
  addArea(d, 'landuse', 'landuse', cls('residential', 'suburb', 'neighbourhood', 'quarter'), landuse);
  addArea(d, 'industrial', 'landuse', cls('commercial', 'industrial', 'retail', 'railway', 'garages', 'quarry', 'dam', 'bus_station', 'military'), industrial);
  addArea(d, 'park', 'park', ['all'], park);
  addArea(d, 'park-landuse', 'landuse', cls('park'), park);
  addArea(d, 'cemetery', 'landuse', cls('cemetery'), cemetery);
  addArea(d, 'institution', 'landuse', cls('school', 'university', 'college', 'kindergarten', 'hospital', 'library'), institution);
  addArea(d, 'recreation', 'landuse', cls('pitch', 'playground', 'track', 'stadium', 'recreation_ground', 'theme_park', 'zoo'), recreation);
  addArea(d, 'airport', 'aeroway', ['all', isPolygon, cls('aerodrome', 'apron', 'runway', 'taxiway', 'helipad')], airport);
  addArea(d, 'limits', '', ['all'], limits, { src: { source: 'limits', minzoom: limits.minzoom } });
}

function addWaterlines({ sources, layers }: Draft, water: NonNullable<StyleExtras['water']>) {
  sources.waterlines = { type: 'image', ...water };
  layers.push({ id: 'waterlines', type: 'raster', source: 'waterlines', paint: { 'raster-fade-duration': 0, 'raster-resampling': 'linear' } });
}

function addPiers(d: Draft) {
  const { pier } = d.s.layers;
  addArea(d, 'pier', 'transportation', ['all', isPolygon, cls('pier', 'bridge')], pier, { opaque: true });
  const edge = { show: pier.show, color: pier.outline ? pier.outlineColor : pier.fill, opacity: 1, dash: 'solid' as const, minzoom: pier.minzoom };
  addLine(d, 'pier-line', 'transportation', ['all', isLine, cls('pier')], edge, widths([[13, 0.5], [16, 2], [18, 5]], 1));
}

function addWaterways(d: Draft) {
  const { waterway } = d.s.layers;
  const stops = [[8, 0.5, 0.1], [14, 1.6, 0.6], [18, 4, 1.5]].flatMap(([z, river, other]) => [z, ['match', ['get', 'class'], 'river', river * waterway.width, other * waterway.width]]);
  const width = ['interpolate', ['exponential', 1.5], ['zoom'], ...stops] as ExpressionSpecification;
  const isIntermittent: ExpressionSpecification = ['==', ['get', 'intermittent'], 1];
  const filter: FilterSpecification = ['all', cls('river', 'canal', 'stream'), notTunnel];
  addLine(d, 'waterway', 'waterway', waterway.intermittent ? [...filter, ['!', isIntermittent]] : filter, waterway, width);
  addLine(d, 'waterway-intermittent', 'waterway', [...filter, isIntermittent], { ...waterway, show: waterway.show && waterway.intermittent, dash: 'dashed' }, width);
}

function addRunways(d: Draft) {
  const { runway } = d.s.layers;
  const src = runway.force ? { source: mergedSource(d, 'aeroway', RUNWAY_DATA_ZOOM), minzoom: forceFloor(d.s, 'layers.runway') } : undefined;
  addLine(d, 'runway', 'aeroway', ['all', isLine, cls('runway')], runway, widths([[6, 0.3], [10, 1], [13, 4], [16, 25], [18, 60]], runway.width, runway.minWidth), src);
  const taxiway = { ...runway, show: runway.show && runway.taxiways, opacity: runway.opacity * 0.8 };
  addLine(d, 'taxiway', 'aeroway', ['all', isLine, cls('taxiway')], taxiway, widths([[12, 0.4], [14, 1.5], [18, 10]], runway.width, runway.minWidth / 2), { source: 'omt', minzoom: Math.max(12, runway.minzoom) });
}

function addBuildings(d: Draft) {
  const { building } = d.s.layers;
  const dataZoom = buildingDataZoom(d.s);
  if (building.force || building.minzoom < dataZoom) {
    const floor = minMergedZoom(dataZoom);
    const src = { source: mergedSource(d, 'buildings', dataZoom), minzoom: building.force ? floor : Math.max(floor, building.minzoom) };
    addArea(d, 'building', 'building', ['all'], building, { src, outlineLayer: 'building_outline', opaque: true });
  } else addArea(d, 'building', 'building', ['all'], building, { opaque: true });
}

function addBoundaries(d: Draft) {
  for (const [id, minLevel, maxLevel] of [['boundary', 2, 4], ['county', 5, 6], ['town', 7, 8]] as const) {
    const l = d.s.layers[id];
    const src = !l.force ? undefined : id === 'boundary' ? { source: 'omt', minzoom: 0 } : { source: mergedSource(d, 'boundary', BORDER_DATA_ZOOM[id]), minzoom: forceFloor(d.s, `layers.${id}`) };
    addLine(d, id, 'boundary', ['all', ['>=', ['get', 'admin_level'], minLevel], ['<=', ['get', 'admin_level'], maxLevel], ['!=', ['get', 'maritime'], 1]], l, l.width, src);
  }
}

function addRoads(d: Draft) {
  const { s, layers } = d;
  const { path, service, minor, tertiary, major, ferry, motorway, rail, bridge } = s.layers;
  const detailZoom = ROAD_DETAIL_ZOOM[s.layers.roadDetail];
  const detailSource = detailZoom ? mergedSource(d, 'roads', detailZoom) : 'omt';
  const sourceFor = (k: RoadForceKey, floor = 0): LayerSource => {
    const l = s.layers[k];
    if (l.force) return { source: mergedSource(d, 'roads', forceDataZoom(s, `layers.${k}`)), minzoom: Math.max(floor, forceFloor(s, `layers.${k}`)) };
    return { source: detailSource, minzoom: Math.max(l.minzoom, floor, detailZoom ? minMergedZoom(detailZoom) : 0) };
  };
  const roads = (...classes: string[]): ExpressionSpecification => ['all', cls(...classes), notTunnel];
  const addBridgeRules = (id: RoadForceKey, filter: ExpressionSpecification, l: LineStyle, gap: ExpressionSpecification) =>
    layers.push({
      id: `${id}-bridge`,
      type: 'line',
      ...sourceFor(id, bridge.force ? 0 : bridge.minzoom),
      'source-layer': 'transportation',
      filter: ['all', filter, isBridge],
      layout: { visibility: visibleIf(l.show && bridge.show), 'line-join': 'round' },
      paint: { 'line-color': bridge.color, 'line-opacity': bridge.opacity, 'line-width': Math.max(bridge.minWidth, bridge.width), 'line-gap-width': gap, ...dashPaint(bridge.dash) },
    });
  const addRoad = (id: RoadForceKey, filter: ExpressionSpecification, l: LineStyle, stops: [number, number][]) => {
    const width = widths(stops, l.width, l.minWidth);
    addLine(d, id, 'transportation', filter, l, width, sourceFor(id));
    addBridgeRules(id, filter, l, width);
  };

  addRoad('path', roads('path', 'track'), path, [[13, 0.3], [18, 1]]);
  const noDriveways: ExpressionSpecification = ['!', ['in', ['coalesce', ['get', 'service'], ''], ['literal', ['driveway', 'parking_aisle']]]];
  addRoad('service', service.driveways ? roads('service') : ['all', cls('service'), notTunnel, noDriveways], service, [[12, 0.12], [14, 0.35], [18, 1.6]]);
  addRoad('minor', roads('minor'), minor, [[11, 0.15], [14, 0.5], [18, 2.2]]);
  addRoad('tertiary', roads('tertiary'), tertiary, [[8, 0.3], [12, 0.8], [18, 4]]);
  addRoad('major', roads('primary', 'secondary'), major, [[8, 0.3], [12, 0.8], [18, 4]]);
  addLine(d, 'ferry', 'transportation', cls('ferry'), ferry, widths([[9, 0.4], [14, 0.8], [18, 1.5]], ferry.width, ferry.minWidth), sourceFor('ferry'));

  addRoad('motorway', roads('motorway', 'trunk'), motorway, motorway.double ? [[6, 0.6], [12, 2.6], [18, 10]] : [[6, 0.5], [12, 1.4], [18, 5]]);
  layers.push({
    id: 'motorway-core',
    type: 'line',
    ...sourceFor('motorway', 9),
    'source-layer': 'transportation',
    filter: roads('motorway', 'trunk'),
    layout: { visibility: visibleIf(motorway.show && motorway.double), 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': s.palette.paper, 'line-width': widths([[9, 0.6], [12, 1.4], [18, 7]], motorway.width) },
  });

  const railFilter: ExpressionSpecification = ['all', cls('rail', 'transit'), notTunnel, ['!', ['has', 'service']]];
  const railWidth = widths([[8, 0.4], [14, 0.9], [18, 1.6]], rail.width, rail.minWidth);
  const tieWidth = widths([[10, 2], [14, 3.5], [18, 7]], rail.width);
  addLine(d, 'rail', 'transportation', railFilter, rail, railWidth, sourceFor('rail'));
  addBridgeRules('rail', railFilter, rail, rail.ties ? tieWidth : railWidth);
  layers.push({
    id: 'rail-ties',
    type: 'line',
    ...sourceFor('rail', 10),
    'source-layer': 'transportation',
    filter: railFilter,
    layout: { visibility: visibleIf(rail.show && rail.ties), 'line-join': 'round' },
    paint: { 'line-color': rail.color, 'line-opacity': rail.opacity, 'line-width': tieWidth, 'line-dasharray': [0.15, 2.5] },
  });
}

function addLabels(d: Draft) {
  const { s, layers } = d;
  const { palette, labels } = s;
  const look = (k: LabelKey) => labelLook(s, k);

  const searched = labels.searchedName.trim().toLowerCase();
  const isSearched: ExpressionSpecification = ['==', ['downcase', ['to-string', NAME]], searched];
  const scaled = (v: number | ExpressionSpecification) => (searched ? (['*', v, ['case', isSearched, labels.searchedScale, 1]] as ExpressionSpecification) : v);
  const textSize = (size: number) => ['interpolate', ['linear'], ['zoom'], ...TEXT_SIZE_STOPS.flatMap(([z, f]) => [z, scaled(size * f)])] as ExpressionSpecification;
  const rank: ExpressionSpecification = ['coalesce', ['get', 'rank'], 99];
  const sortKey: ExpressionSpecification = searched ? ['case', isSearched, -1, rank] : rank;

  const detailZoom = LABEL_DETAIL_ZOOM[labels.detail];
  const detailSource = detailZoom ? mergedSource(d, 'detail', detailZoom) : 'omt';
  const sourceFor = (k: LabelForceKey | 'capital'): LayerSource => {
    const c = labels[k];
    if (k !== 'capital' && c.force) return { source: mergedSource(d, 'detail', forceDataZoom(s, `labels.${k}`)), minzoom: forceFloor(s, `labels.${k}`) };
    if (UNMERGED_LABELS.includes(k)) return { source: 'omt', minzoom: c.minzoom };
    return { source: detailSource, minzoom: Math.max(c.minzoom, detailZoom ? minMergedZoom(detailZoom) : 0) };
  };

  const addSymbol = (k: LabelKey, src: LayerSource, sourceLayer: string, filter: FilterSpecification, show: boolean, layout: SymbolLayout, color = palette.label) => {
    const { font, halo } = look(k);
    layers.push({
      id: `label-${k}`,
      type: 'symbol',
      ...src,
      'source-layer': sourceLayer,
      filter,
      layout: { visibility: visibleIf(show), 'text-field': NAME, 'text-font': [font], 'text-padding': labels.padding, 'text-allow-overlap': labels.allowOverlap, ...layout },
      paint: { 'text-color': color, 'text-halo-color': haloColor(halo), 'text-halo-width': halo.width, 'text-halo-blur': halo.blur },
    });
  };
  const pointLettering = (k: LabelKey, size: number | ExpressionSpecification = textSize(look(k).size)): SymbolLayout => ({
    'text-size': size,
    'text-letter-spacing': look(k).spacing,
    'text-transform': transformFor(look(k).case),
    'text-max-width': textMaxWidth(k),
    'symbol-sort-key': sortKey,
  });

  const street = look('street');
  const streetSource: LayerSource = labels.street.force ? { source: mergedSource(d, 'streets', forceDataZoom(s, 'labels.street')), minzoom: forceFloor(s, 'labels.street') } : { source: 'omt', minzoom: labels.street.minzoom };
  addSymbol('street', streetSource, 'transportation_name', cls('primary', 'secondary', 'tertiary', 'minor', 'trunk'), labels.street.show, {
    ...(street.case === 'small' ? { 'text-field': ['format', ['slice', NAME, 0, 1], {}, ['slice', NAME, 1], { 'font-scale': SMALL_CAPS }] } : {}),
    'symbol-placement': 'line',
    'text-size': textSize(street.size),
    'text-letter-spacing': street.spacing,
    'text-transform': transformFor(street.case),
    'text-max-angle': 30,
  });

  const poiClasses = (Object.keys(POI_GROUPS) as PoiGroup[]).filter((g) => labels.poiGroups[g]).flatMap((g) => [...POI_GROUPS[g]]);
  const poiFilter: FilterSpecification = ['all', cls(...poiClasses), ['has', 'name']];
  const poiShow = labels.poi.show && poiClasses.length > 0;
  layers.push({
    id: 'poi-marker',
    type: 'circle',
    ...sourceFor('poi'),
    'source-layer': 'poi',
    filter: poiFilter,
    layout: { visibility: visibleIf(poiShow && labels.poiMarker) },
    paint: { 'circle-color': palette.label, 'circle-radius': Math.max(1, look('poi').size * 0.18), 'circle-stroke-color': palette.halo, 'circle-stroke-width': 0.8 },
  });
  addSymbol('poi', sourceFor('poi'), 'poi', poiFilter, poiShow, { ...pointLettering('poi'), ...(labels.poiMarker ? { 'text-anchor': 'left', 'text-offset': [POI_TEXT_GAP, 0] } : {}) });

  const waterSize = look('water').size;
  const waterTextSize = scaled(match(['get', 'class'], WATER_SIZE.flatMap(([classes, factor]) => [classes, waterSize * factor]), waterSize));
  addSymbol('water', sourceFor('water'), 'water_name', ['all'], labels.water.show, pointLettering('water', waterTextSize), palette.waterLabel);
  addSymbol('peak', sourceFor('peak'), 'mountain_peak', ['all', cls('peak', 'volcano', 'saddle', 'ridge', 'cliff'), ['has', 'name']], labels.peak.show, pointLettering('peak'));

  const isCapital: ExpressionSpecification = ['in', ['get', 'capital'], ['literal', [2, 3, 4]]];
  const places: [LabelForceKey | 'capital', FilterSpecification][] = [
    ['island', cls('island')],
    ['suburb', cls('suburb', 'borough', 'neighbourhood', 'quarter')],
    ['village', cls('village', 'hamlet')],
    ['town', cls('town')],
    ['city', ['all', cls('city'), ['!', isCapital]]],
    ['capital', ['all', cls('city'), isCapital]],
  ];
  for (const [k, filter] of places) addSymbol(k, sourceFor(k), 'place', filter, labels[k].show, pointLettering(k));
}

function addFittedLabels({ s, sources, layers }: Draft, { mode, data }: StyleExtras['labels']) {
  const { palette } = s;
  sources.fitted = { type: 'geojson', data };
  const halos: LayerSpecification[] = [];
  const texts: LayerSpecification[] = [];
  for (const id of fittedLabelLayers(s)) {
    const original = layers.find((l) => l.id === id) as LabelLayer;
    const ofLabel: ExpressionSpecification = ['==', ['get', '_layer'], id];
    const layout: SymbolLayout = { ...original.layout, 'text-allow-overlap': true, 'text-ignore-placement': true };
    delete layout['symbol-placement'];
    delete layout['text-max-angle'];
    const curvedLayout: SymbolLayout = { ...layout, ...LETTER_LAYOUT, 'text-size': timesLetterScale(layout['text-size'] as ExpressionSpecification) };
    delete curvedLayout['symbol-sort-key'];
    delete curvedLayout['text-max-width'];
    const copies: LabelLayer[] = [
      { id: `${id}-fit`, type: 'symbol', source: 'fitted', filter: ['all', ofLabel, ['!', isLetter]], layout: { ...layout, 'text-field': RUNS_FIELD, 'text-transform': 'none' }, paint: original.paint },
      { id: `${id}-fit-curve`, type: 'symbol', source: 'fitted', filter: ['all', ofLabel, isLetter], layout: curvedLayout, paint: original.paint },
    ];
    for (const copy of copies) {
      halos.push({ ...copy, id: `${copy.id}-halo`, paint: { ...copy.paint, 'text-color': copy.paint['text-halo-color'] } });
      texts.push({ ...copy, paint: { ...copy.paint, 'text-halo-width': 0 } });
    }
    if (mode === 'ghost') original.paint = { ...original.paint, 'text-opacity': 0 };
    else original.layout = { ...original.layout, visibility: 'none' };
  }

  const underline: LayerSpecification = {
    id: 'label-underline',
    type: 'line',
    source: 'fitted',
    filter: ['==', ['get', '_layer'], 'underline'],
    paint: { 'line-color': ['case', ['==', ['get', '_of'], 'label-water'], palette.waterLabel, palette.label], 'line-width': ['get', '_w'] },
  };
  const perLabel = (value: (halo: LabelLook['halo']) => unknown, fallback: unknown) =>
    match(['get', '_of'], fittedLabelLayers(s).flatMap((id) => [id, value(labelLook(s, labelKeyOf(id)).halo)]), fallback);
  halos.push({
    ...underline,
    id: 'label-underline-halo',
    paint: {
      'line-color': perLabel(haloColor, 'rgba(0, 0, 0, 0)'),
      'line-width': ['+', ['get', '_w'], perLabel((halo) => halo.width * 2, 0)],
      'line-blur': perLabel((halo) => halo.blur, 0),
    },
  });
  const boxes: LayerSpecification = {
    id: 'label-box',
    type: 'fill',
    source: 'fitted',
    filter: ['==', ['get', '_layer'], 'box'],
    paint: { 'fill-color': ['get', '_color'], 'fill-opacity': ['get', '_opacity'] },
  };
  layers.push(boxes, ...halos, underline, ...texts);
}

export function buildStyle(s: Settings, extras: StyleExtras): StyleSpecification {
  const d: Draft = {
    s,
    sources: {
      omt: { type: 'vector', url: TILES_URL },
      limits: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: s.target.limits } } },
    },
    layers: [],
  };
  addAreas(d);
  if (extras.water) addWaterlines(d, extras.water);
  addPiers(d);
  addWaterways(d);
  addRunways(d);
  addBuildings(d);
  addBoundaries(d);
  addRoads(d);
  addLabels(d);
  addFittedLabels(d, extras.labels);
  return { version: 8, sources: d.sources, layers: d.layers };
}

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
