import type { Adjust } from './colors';
import { parseFace } from './fonts';

// All user-tweakable state. The style, water lines, poster and export derive from
// a Settings object: a new knob is a field here plus a control in main.ts.

export type Dash = 'solid' | 'dashed' | 'dotted' | 'dash-dot';
export type Pattern = 'none' | 'hatch' | 'hatch-back' | 'crosshatch' | 'horizontal' | 'vertical' | 'dots' | 'dots-offset' | 'stipple';

export const DASHES: Dash[] = ['solid', 'dashed', 'dotted', 'dash-dot'];
export const PATTERNS: Pattern[] = ['none', 'hatch', 'hatch-back', 'crosshatch', 'horizontal', 'vertical', 'dots', 'dots-offset', 'stipple'];

/** A line feature class (roads, rails, rivers, boundaries). */
export interface LineStyle {
  show: boolean;
  color: string;
  width: number; // multiplier on the built-in zoom ramp
  opacity: number;
  dash: Dash;
  minzoom: number;
  minWidth: number; // px floor, so thin roads stay visible when zoomed out
  force: boolean; // roads: keep drawing zoomed out, from merged detailed tiles (style/vintage.ts forceDataZoom)
}

/** Data source for roads/labels: each zoom's own tiles, or merged from more detailed ones (style/tiles.ts). */
export type Detail = 'standard' | 'more' | 'all';
export const DETAILS: Detail[] = ['standard', 'more', 'all'];

/** A polygon feature class: tint fill, optional engraved pattern, optional border. */
export interface AreaStyle {
  show: boolean;
  fill: string;
  fillOpacity: number;
  pattern: Pattern;
  patternColor: string;
  patternOpacity: number;
  patternSpacing: number; // px
  patternWidth: number; // px
  outline: boolean;
  outlineColor: string;
  outlineWidth: number; // px
  outlineOpacity: number;
  outlineDash: Dash;
  minzoom: number;
}

/** Label case. Title case keeps names as the map data writes them; small caps are capitals with a larger first letter. */
export type LabelCase = 'upper' | 'lower' | 'title' | 'small';

/** The lettering every label starts from (the Labels section's Default). */
export interface LabelStyle {
  font: string; // family; Bold and Italic pick its face (labels/style.ts)
  bold: boolean;
  italic: boolean;
  underline: boolean;
  case: LabelCase;
  size: number; // px at zoom 12, scaled per class (LABEL_SIZE)
  letterSpacing: number; // em, scaled per class (labels/style.ts SPACING)
  curve: number; // -1..1 arc; streets follow their road and places of interest stay straight
  // The halo's colour is palette.halo, so themes set it.
  haloWidth: number; // distance the halo extends from the letters, px
  haloBlur: number; // px
  haloOpacity: number;
}

/** The lettering every line of poster text starts from (the Text section's Default): Bold and Italic pick the family's face. */
export interface PosterLettering {
  font: string; // family
  bold: boolean;
  italic: boolean;
  underline: boolean;
  case: LabelCase;
  size: number; // pt, scaled per line (TEXT_SIZE)
  letterSpacing: number; // em
  curve: number; // -1..1 arc, as for labels: positive bows upward ∩
}

/** A line of text in the poster's margins (title text: empty = the searched place). Its own lettering, or null to follow the Default (poster.style). */
export type PosterText = { show: boolean; text: string } & { [K in keyof PosterLettering]: PosterLettering[K] | null };

export type PosterTextKey = 'title' | 'subtitle' | 'credits' | 'date';

/** Each line's size as a share of the Default's, so the base defaults (66, 22, 13 and 13 pt from 13) come out exact. */
export const TEXT_SIZE: Record<PosterTextKey, number> = { title: 66 / 13, subtitle: 22 / 13, credits: 1, date: 1 };

/** Each label class's size as a share of the Default's, from the base defaults at a Default of 10 px. */
export const LABEL_SIZE = { capital: 2.4, city: 1.7, town: 1.4, village: 1, suburb: 0.95, island: 1, peak: 0.85, water: 1.3, street: 0.9, poi: 0.8 } as const;

export interface LabelClass {
  show: boolean;
  size: number | null; // px at zoom 12; null follows the Default's size (LABEL_SIZE)
  minzoom: number; // zoom at which this class starts to appear
  force: boolean; // keep showing zoomed out, from merged detailed tiles (style/vintage.ts forceDataZoom)
  // This class's own lettering; null follows the Default (labels.style).
  font: string | null;
  bold: boolean | null;
  italic: boolean | null;
  underline: boolean | null;
  case: LabelCase | null;
  letterSpacing: number | null; // em
  curve: number | null;
  haloColor: string | null;
  haloWidth: number | null;
  haloBlur: number | null;
  haloOpacity: number | null;
}

/** Groups of OpenMapTiles POI classes offered as label categories. */
export const POI_GROUPS = {
  education: ['school', 'college'], // OpenMapTiles files kindergartens under school
  health: ['hospital'],
  worship: ['place_of_worship'],
  civic: ['town_hall', 'library', 'post', 'police', 'fire_station'],
  culture: ['museum', 'theatre', 'cinema', 'art_gallery', 'attraction', 'monument', 'castle', 'aquarium'],
  parks: ['park', 'garden', 'golf', 'stadium', 'zoo', 'campsite'],
  transport: ['railway', 'ferry_terminal', 'aerialway', 'harbor'],
  commerce: ['shop', 'grocery', 'restaurant', 'cafe', 'bar', 'lodging'],
} as const;
export type PoiGroup = keyof typeof POI_GROUPS;

/** Colours that aren't tied to one layer. */
export interface Palette {
  paper: string;
  water: string;
  waterLines: string;
  label: string;
  waterLabel: string;
  halo: string;
}

// Each layer is one option in docs/layer-framework.md, which maps it to OpenMapTiles classes.
export interface Layers {
  motorway: LineStyle & { double: boolean };
  major: LineStyle; // primary, secondary
  tertiary: LineStyle;
  minor: LineStyle;
  service: LineStyle & { driveways: boolean }; // driveways: include driveways and parking aisles
  path: LineStyle;
  bridge: LineStyle; // rules either side of roads and rails on bridges; width is the rule's px
  ferry: LineStyle;
  rail: LineStyle & { ties: boolean };
  waterway: LineStyle & { intermittent: boolean }; // intermittent: dash seasonal streams
  boundary: LineStyle; // admin levels 2–4: national, state
  county: LineStyle; // admin levels 5–6
  town: LineStyle; // admin levels 7–8: towns, cities
  runway: LineStyle & { taxiways: boolean };
  building: AreaStyle & { houses: boolean };
  pier: AreaStyle; // piers and wharves, drawn over the water
  limits: AreaStyle; // the searched place's boundary (target.limits)
  landuse: AreaStyle;
  industrial: AreaStyle;
  park: AreaStyle;
  cemetery: AreaStyle;
  institution: AreaStyle; // schools, colleges, hospitals, libraries
  recreation: AreaStyle; // pitches, playgrounds, tracks, stadiums
  airport: AreaStyle; // airport grounds, aprons, runway surfaces
  grass: AreaStyle;
  wood: AreaStyle;
  wetland: AreaStyle;
  bare: AreaStyle; // sand, beach, rock, ice
  roadDetail: Detail; // more = zoom-12 streets from zoom 8; all = every zoom-14 road from zoom 10
}

export type Quality = 0.5 | 0.75 | 1 | 2;

/** original: stock OpenFreeMap style; vintage: our style, whole map; preview: the poster as exported. */
export type Mode = 'original' | 'vintage' | 'preview';

export type ExportFormat = 'png' | 'jpeg' | 'pdf';

/** How Place only draws the line where the map stops: nothing, the neatline's double rule, the water's rings, or the neighbours faded. */
export type LimitsEdge = 'none' | 'rule' | 'rings' | 'ghost';

export interface Settings {
  mode: Mode;
  previewQuality: Quality; // on-screen pixel ratio; exports always render at full size
  template: string; // the built-in template these settings started from; resets return to its values
  palette: Palette;
  adjust: Adjust; // global colour adjustments (colors.ts)
  water: {
    enabled: boolean;
    inland: boolean; // include lakes/rivers polygons, not just ocean
    fillOpacity: number;
    spacing: number; // px between first rings
    growth: number; // spacing multiplier per ring (1 = even)
    lineWidth: number;
    rings: number;
    falloff: number; // fade exponent toward the last ring
    opacity: number;
    shoreWidth: number;
    jitter: number; // hand-drawn wobble, fraction of spacing
    jitterScale: number; // wobble wavelength in px
  };
  layers: Layers;
  labels: {
    style: LabelStyle;
    framePadding: number; // px kept between labels and the poster edge
    maxShift: number; // px a label may be nudged to fit; further out and it's hidden
    padding: number; // px of space MapLibre keeps around each label (lower = denser)
    allowOverlap: boolean; // show every label even when they collide
    detail: Detail; // more = zoom-11 suburbs and hamlets; all = every zoom-14 name
    searchedName: string; // last searched place; its label is drawn searchedScale× larger
    searchedScale: number;
    capital: LabelClass;
    city: LabelClass;
    town: LabelClass;
    village: LabelClass;
    suburb: LabelClass;
    water: LabelClass;
    street: LabelClass;
    island: LabelClass;
    peak: LabelClass; // hills and cliffs
    poi: LabelClass;
    poiMarker: boolean;
    poiGroups: Record<PoiGroup, boolean>;
  };
  paper: {
    grain: number; // 0..1
    grainSize: number; // px
  };
  export: {
    width: number;
    height: number;
    unit: 'in' | 'cm';
    dpi: number;
    format: ExportFormat;
    rotate: boolean; // turns the poster sideways: width and height swap
  };
  /** Margins and their text (poster.ts); lengths in the export unit, sizes in points. */
  poster: {
    margins: { top: number; bottom: number; left: number; right: number };
    textColor: string; // border, title and footer
    style: PosterLettering; // the Default every line follows where its own value is null
    border: 'none' | 'single' | 'double';
    borderWidth: number; // pt
    title: PosterText & {
      align: 'left' | 'center' | 'right'; // the subtitle sits under it, aligned the same
      offset: number; // pt, nudges the title and subtitle down (+) or up (-)
    };
    subtitle: PosterText;
    credits: PosterText & { offset: number }; // empty text = OpenStreetMap / OpenFreeMap credit; offset: pt below the map's border
    date: PosterText & { offset: number }; // empty text = current month and year
  };
  /** Where a searched place lands in the map area: offsets are % of the distance from centre to edge. */
  target: {
    offset: boolean;
    up: number;
    right: number;
    at: [number, number] | null; // last searched place
    limits: number[][][][]; // its boundary as MultiPolygon coordinates, if it has one
    // Place only: the map is fitted to the limits and nothing past them is drawn (limits.ts).
    placeOnly: boolean;
    edge: LimitsEdge;
    outside: 'white' | 'paper'; // what fills the map area past the limits
    fitPadding: number; // % of the map area kept clear around the limits
  };
  view: {
    center: [number, number];
    zoom: number;
    bearing: number;
  };
}

/** Bundled fonts; fonts added from Google Fonts are listed in /fonts/fonts.json. */
export const BUNDLED_FONTS = [
  'IM Fell English Regular',
  'IM Fell English Italic',
  'IM Fell English SC Regular',
  'IM Fell DW Pica Regular',
  'IM Fell DW Pica Italic',
  'Old Standard TT Regular',
  'Old Standard TT Italic',
  'Old Standard TT Bold',
  'Libre Caslon Text Regular',
  'Libre Caslon Text Italic',
  'Libre Caslon Text Bold',
  'Libre Caslon Text Bold Italic',
  'Jost Medium',
  'Jost Medium Italic',
  'Jost Bold',
  'Jost Bold Italic',
];

const line = (show: boolean, color: string, opacity = 1, extra: Partial<LineStyle> = {}): LineStyle => ({
  show,
  color,
  width: 1,
  opacity,
  dash: 'solid',
  minzoom: 0,
  minWidth: 0,
  force: false,
  ...extra,
});

const area = (show: boolean, fill: string, fillOpacity: number, extra: Partial<AreaStyle> = {}): AreaStyle => ({
  show,
  fill,
  fillOpacity,
  pattern: 'none',
  patternColor: '#3a2e21',
  patternOpacity: 0.5,
  patternSpacing: 4,
  patternWidth: 0.5,
  outline: false,
  outlineColor: '#3a2e21',
  outlineWidth: 0.5,
  outlineOpacity: 0.6,
  outlineDash: 'solid',
  minzoom: 0,
  ...extra,
});

const label = (show: boolean, minzoom: number, look: Partial<LabelClass> = {}): LabelClass => ({
  show,
  size: null,
  minzoom,
  force: false,
  font: null,
  bold: null,
  italic: null,
  underline: null,
  case: null,
  letterSpacing: null,
  curve: null,
  haloColor: null,
  haloWidth: null,
  haloBlur: null,
  haloOpacity: null,
  ...look,
});
// Water names, islands, hills and places of interest in an engraver's italic; streets in a plain roman.
const ITALIC: Partial<LabelClass> = { font: 'IM Fell English', bold: false, italic: true };

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

/** A theme sets the global palette plus the colours of every layer. */
export interface Theme {
  palette: Palette;
  posterText?: string; // border, title and footer ink on the white margins; the label colour unless that is too light
  layers: DeepPartial<Layers>;
}

function themeLayers(c: {
  ink: string;
  road: string;
  landuse: string;
  park: string;
  wood: string;
  building: string;
  boundary: string;
  river: string;
  institution?: string;
}): DeepPartial<Layers> {
  const lines = (color: string) => ({ color });
  const areaC = (fill: string, ink = c.ink) => ({ fill, patternColor: ink, outlineColor: ink });
  return {
    motorway: lines(c.road),
    major: lines(c.road),
    tertiary: lines(c.road),
    minor: lines(c.road),
    service: lines(c.road),
    path: lines(c.road),
    bridge: lines(c.ink),
    ferry: lines(c.river),
    rail: lines(c.ink),
    waterway: lines(c.river),
    boundary: lines(c.boundary),
    county: lines(c.boundary),
    town: lines(c.boundary),
    runway: lines(c.ink),
    building: areaC(c.building),
    pier: areaC(c.building),
    limits: areaC(c.building, c.boundary),
    landuse: areaC(c.landuse),
    industrial: areaC(c.landuse),
    park: areaC(c.park),
    cemetery: areaC(c.park),
    institution: areaC(c.institution ?? c.park),
    recreation: areaC(c.park),
    airport: areaC(c.landuse),
    grass: areaC(c.park),
    wood: areaC(c.wood),
    wetland: areaC(c.park, c.river),
    bare: areaC(c.landuse),
  };
}

export const THEMES: Record<string, Theme> = {
  'Sepia 1875': {
    palette: { paper: '#e9d8b0', water: '#e7d5ad', waterLines: '#3f3427', label: '#231b13', waterLabel: '#3a2f22', halo: '#e9d8b0' },
    layers: themeLayers({
      ink: '#33291e',
      road: '#33291e',
      landuse: '#c9a56b',
      park: '#d6c393',
      wood: '#cdbb8c',
      building: '#a8865a',
      boundary: '#5e4c37',
      river: '#3f3427',
      institution: '#cfd2a4',
    }),
  },
  'Faded Blueprint': {
    palette: { paper: '#2b4f78', water: '#244668', waterLines: '#c9d8e8', label: '#f1f5f9', waterLabel: '#d5e2ee', halo: '#2b4f78' },
    posterText: '#2b4f78',
    layers: themeLayers({
      ink: '#e3ecf4',
      road: '#e3ecf4',
      landuse: '#335a84',
      park: '#30587f',
      wood: '#30587f',
      building: '#3a6290',
      boundary: '#a9c0d8',
      river: '#c9d8e8',
    }),
  },
  'Monochrome Ink': {
    palette: { paper: '#f6f3ec', water: '#f6f3ec', waterLines: '#1a1a1a', label: '#111111', waterLabel: '#222222', halo: '#f6f3ec' },
    layers: themeLayers({
      ink: '#141414',
      road: '#141414',
      landuse: '#e6e2d8',
      park: '#e8e5dc',
      wood: '#e4e1d7',
      building: '#cfcac0',
      boundary: '#555555',
      river: '#1a1a1a',
    }),
  },
  'Nautical Chart': {
    palette: { paper: '#f1ead6', water: '#dfe6e0', waterLines: '#4f6d75', label: '#1e2b33', waterLabel: '#2f5561', halo: '#f1ead6' },
    layers: themeLayers({
      ink: '#2c3438',
      road: '#3b3a36',
      landuse: '#e6d6b0',
      park: '#d9dcb6',
      wood: '#cfd5ae',
      building: '#cdb68d',
      boundary: '#a3473a',
      river: '#4f6d75',
    }),
  },
  'Antique Atlas': {
    palette: { paper: '#efe2c2', water: '#d7e1d5', waterLines: '#5b6f63', label: '#2b2116', waterLabel: '#3e5546', halo: '#efe2c2' },
    layers: themeLayers({
      ink: '#3a2c20',
      road: '#6b3f2a',
      landuse: '#ecc7b4',
      park: '#cfd9a6',
      wood: '#bccf97',
      building: '#d9a78f',
      boundary: '#b5503a',
      river: '#5b6f63',
    }),
  },
  'Ink on Parchment': {
    palette: { paper: '#dcc89c', water: '#d6c194', waterLines: '#2a1d10', label: '#1c130a', waterLabel: '#2a1d10', halo: '#dcc89c' },
    layers: themeLayers({
      ink: '#24180c',
      road: '#24180c',
      landuse: '#c3a671',
      park: '#c9b483',
      wood: '#bda877',
      building: '#9b7a4b',
      boundary: '#4a3620',
      river: '#2a1d10',
    }),
  },
  'Midnight Engraving': {
    palette: { paper: '#1d1f24', water: '#191b20', waterLines: '#c9b98f', label: '#efe3c2', waterLabel: '#cdbf98', halo: '#1d1f24' },
    posterText: '#1d1f24',
    layers: themeLayers({
      ink: '#d8c9a0',
      road: '#d8c9a0',
      landuse: '#2a2c31',
      park: '#262a26',
      wood: '#23271f',
      building: '#3a3833',
      boundary: '#8b7c5a',
      river: '#c9b98f',
    }),
  },
  Cyanotype: {
    palette: { paper: '#1f3f73', water: '#1b3866', waterLines: '#e8eef8', label: '#f6f8fc', waterLabel: '#dfe8f5', halo: '#1f3f73' },
    posterText: '#1f3f73',
    layers: themeLayers({
      ink: '#eef3fa',
      road: '#eef3fa',
      landuse: '#28497f',
      park: '#25477b',
      wood: '#24457a',
      building: '#36598f',
      boundary: '#b8cbe6',
      river: '#e8eef8',
    }),
  },
  'Woodblock Indigo': {
    palette: { paper: '#f2ead8', water: '#dfe3e6', waterLines: '#27466b', label: '#1d2a3d', waterLabel: '#27466b', halo: '#f2ead8' },
    layers: themeLayers({
      ink: '#1f2d42',
      road: '#1f2d42',
      landuse: '#e9c9b8',
      park: '#d6dcc2',
      wood: '#c3cdb0',
      building: '#d79a85',
      boundary: '#c0392b',
      river: '#27466b',
    }),
  },
  'Survey Khaki': {
    palette: { paper: '#e6dfc4', water: '#d4d8c4', waterLines: '#4d5a3f', label: '#262a1c', waterLabel: '#3f4a32', halo: '#e6dfc4' },
    layers: themeLayers({
      ink: '#2f3323',
      road: '#5b3d26',
      landuse: '#d6c79b',
      park: '#c6cc9c',
      wood: '#b3bd89',
      building: '#b9a172',
      boundary: '#8a3b2a',
      river: '#4d5a3f',
    }),
  },
  'Hand-tinted': {
    palette: { paper: '#efe3c4', water: '#cbd6c9', waterLines: '#3e5a5a', label: '#2e241b', waterLabel: '#2f4848', halo: '#efe3c4' },
    layers: themeLayers({
      ink: '#3b2f25',
      road: '#5a3b2a',
      landuse: '#e9c9b0',
      park: '#c9d3a2',
      wood: '#bccb94',
      building: '#ddb79a',
      boundary: '#a2452f',
      river: '#3e5a5a',
    }),
  },
};

// Deep merge that keeps only known keys, so old presets pick up new fields.
export function merge<T>(base: T, over: unknown): T {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) {
    return (over === undefined || (over !== null && typeof over === 'object' && !Array.isArray(over)) ? base : over) as T;
  }
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  if (over && typeof over === 'object') {
    for (const [k, v] of Object.entries(over)) {
      if (k in out) out[k] = merge(out[k], v);
    }
  }
  return out as T;
}

export function applyTheme(s: Settings, theme: Theme): Settings {
  return {
    ...s,
    palette: { ...theme.palette },
    layers: merge(s.layers, theme.layers),
    poster: { ...s.poster, textColor: theme.posterText ?? theme.palette.label },
  };
}

const BASE_LAYERS: Layers = {
  motorway: { ...line(true, '#000', 1), double: true },
  major: line(true, '#000', 0.95),
  tertiary: line(true, '#000', 0.9, { width: 0.75 }),
  minor: line(true, '#000', 0.8, { minWidth: 0.35 }),
  service: { ...line(true, '#000', 0.6, { minzoom: 13 }), driveways: false },
  path: line(false, '#000', 0.6, { dash: 'dotted', minzoom: 13 }),
  bridge: line(true, '#000', 0.85, { width: 0.6, minzoom: 12 }),
  ferry: line(true, '#000', 0.6, { dash: 'dashed', minzoom: 9 }),
  rail: { ...line(true, '#000', 0.9), ties: true },
  waterway: { ...line(true, '#000', 0.9), intermittent: true },
  // The reference rules state lines solid, county lines in long dashes and town lines dash-dot.
  boundary: line(true, '#000', 0.6, { width: 1.4 }),
  county: line(true, '#000', 0.6, { dash: 'dashed' }),
  town: line(true, '#000', 0.6, { dash: 'dash-dot', width: 0.8 }),
  runway: { ...line(true, '#000', 0.8, { minzoom: 10 }), taxiways: true },
  building: { ...area(true, '#000', 0.55, { outline: true, outlineWidth: 0.4, outlineOpacity: 0.7, minzoom: 13 }), houses: true },
  pier: area(true, '#000', 0.45, { outline: true, outlineWidth: 0.5, outlineOpacity: 0.8, minzoom: 12 }),
  // Off until wanted: "Tinted portion shows corporate limits" on the reference.
  limits: area(false, '#000', 0.3, { outline: true, outlineWidth: 0.8, outlineOpacity: 0.7, outlineDash: 'dash-dot' }),
  landuse: area(true, '#000', 0.32, { pattern: 'hatch', patternOpacity: 0.14, patternSpacing: 3 }),
  industrial: area(true, '#000', 0.3, { pattern: 'crosshatch', patternOpacity: 0.15, patternSpacing: 4 }),
  park: area(true, '#000', 0.6, { outline: true, outlineDash: 'dotted', outlineOpacity: 0.5, minzoom: 0 }),
  cemetery: area(true, '#000', 0.6, { pattern: 'dots-offset', patternOpacity: 0.3, patternSpacing: 6, outline: true, outlineOpacity: 0.5, minzoom: 12 }),
  institution: area(true, '#000', 0.75, { outline: true, outlineWidth: 0.5, outlineOpacity: 0.45 }),
  recreation: area(true, '#000', 0.5, { outline: true, outlineDash: 'dotted', outlineOpacity: 0.4, minzoom: 12 }),
  airport: area(true, '#000', 0.35, { pattern: 'dots-offset', patternOpacity: 0.25, patternSpacing: 5, minzoom: 9 }),
  grass: area(true, '#000', 0.35),
  wood: area(true, '#000', 0.45, { pattern: 'stipple', patternOpacity: 0.35, patternSpacing: 5, patternWidth: 0.7 }),
  wetland: area(true, '#000', 0.3, { pattern: 'dots', patternOpacity: 0.45, patternSpacing: 4, patternWidth: 0.8 }),
  bare: area(true, '#000', 0.15, { pattern: 'stipple', patternOpacity: 0.4, patternSpacing: 4, patternWidth: 0.6 }),
  roadDetail: 'standard',
};

// Every line follows the Default; the credits and the date keep a footer's italic of their own.
const FOLLOW: PosterText = { show: true, text: '', font: null, bold: null, italic: null, underline: null, case: null, size: null, letterSpacing: null, curve: null };
const FOOTER_TEXT: PosterText = { ...FOLLOW, font: 'IM Fell English', bold: false, italic: true, case: 'title', letterSpacing: 0 };

export const DEFAULTS: Settings = {
  mode: 'vintage',
  previewQuality: 1,
  // These base defaults are the Boston 1875 look; new users start from Ink Trace instead (templates.ts).
  template: 'Boston 1875',
  palette: { ...THEMES['Sepia 1875'].palette },
  adjust: { brightness: 0, contrast: 0, saturation: 0, hue: 0, warmth: 0, fade: 0 },
  water: {
    enabled: true,
    inland: true,
    fillOpacity: 1,
    spacing: 1.7,
    growth: 1.035,
    lineWidth: 0.4,
    rings: 45,
    falloff: 0.8,
    opacity: 0.85,
    shoreWidth: 1.1,
    jitter: 0.25,
    jitterScale: 18,
  },
  layers: merge(BASE_LAYERS, THEMES['Sepia 1875'].layers),
  labels: {
    style: { font: 'Old Standard TT', bold: true, italic: false, underline: false, case: 'upper', size: 10, letterSpacing: 0.2, curve: 0, haloWidth: 1.5, haloBlur: 0, haloOpacity: 1 },
    framePadding: 10,
    maxShift: 120,
    padding: 4,
    allowOverlap: false,
    detail: 'standard',
    searchedName: '',
    searchedScale: 1.4,
    capital: label(true, 3),
    city: label(true, 4),
    town: label(true, 7),
    village: label(true, 9),
    suburb: label(true, 11),
    water: label(true, 0, ITALIC),
    street: label(false, 13, { font: 'IM Fell DW Pica', bold: false, case: 'title' }),
    island: label(true, 10, ITALIC),
    peak: label(true, 11, { ...ITALIC, case: 'title' }),
    poi: label(false, 14, { ...ITALIC, case: 'title' }),
    poiMarker: true,
    poiGroups: { education: true, health: true, worship: true, civic: true, culture: true, parks: false, transport: true, commerce: false },
  },
  paper: {
    grain: 0.3,
    grainSize: 1.5,
  },
  export: {
    width: 18,
    height: 24,
    unit: 'in',
    dpi: 300,
    format: 'png',
    rotate: false,
  },
  poster: {
    margins: { top: 2.6, bottom: 1.2, left: 1.2, right: 1.2 },
    textColor: '#231b13',
    border: 'double',
    borderWidth: 1,
    style: { font: 'Old Standard TT', bold: true, italic: false, underline: false, case: 'upper', size: 13, letterSpacing: 0.35, curve: 0 },
    title: {
      ...FOLLOW,
      align: 'center',
      offset: 0,
    },
    subtitle: { ...FOLLOW },
    credits: { ...FOOTER_TEXT, offset: 9 },
    date: { ...FOOTER_TEXT, offset: 9 },
  },
  target: { offset: false, up: 33, right: 0, at: null, limits: [], placeOnly: false, edge: 'rule', outside: 'white', fitPadding: 5 },
  view: {
    center: [-71.03, 42.33],
    zoom: 11.2,
    bearing: 0,
  },
};

const STORAGE_KEY = 'map-art:settings:v2';
const PRESETS_KEY = 'map-art:presets:v2';

export function withDefaults(partial: unknown): Settings {
  upgradeLabels(partial);
  upgradeLabelExtras(partial);
  upgradePoster(partial);
  upgradePosterText(partial);
  upgradeDefaults(partial);
  return merge(structuredClone(DEFAULTS), partial);
}

/** Settings saved when halos and the two curves (places, water) were section-wide: move them into the Default and its classes. */
function upgradeLabelExtras(saved: any) {
  const lb = saved?.labels;
  if (!lb?.style || typeof lb !== 'object' || 'curve' in lb.style) return;
  const place = lb.placeCurve ?? 0;
  const water = lb.waterCurve ?? 0;
  Object.assign(lb.style, { curve: place, haloWidth: lb.haloWidth ?? 1.5, haloBlur: lb.haloBlur ?? 0, haloOpacity: lb.haloOpacity ?? 1 });
  // Water and islands took the water curve; hills and places of interest were never curved.
  for (const k of ['water', 'island']) if (lb[k]) lb[k].curve = water === place ? null : water;
  if (lb.peak && place) lb.peak.curve = 0;
}

/** Settings saved when the poster's title and footer named a face and the title had an Uppercase switch: convert them in place. */
function upgradePoster(saved: any) {
  for (const k of ['title', 'footer']) {
    const t = saved?.poster?.[k];
    if (!t || typeof t !== 'object' || typeof t.font !== 'string' || 'bold' in t) continue;
    const f = parseFace(t.font);
    Object.assign(t, { font: f.family, bold: f.bold, italic: f.italic, underline: false });
    if (k === 'title') t.case = t.uppercase === false ? 'title' : 'upper';
  }
}

/** Settings saved when the subtitle shared the title's lettering and the credits and date shared one footer: split them in place. */
function upgradePosterText(saved: any) {
  const P = saved?.poster;
  if (!P || typeof P !== 'object' || (P.subtitle && typeof P.subtitle === 'object')) return;
  const t = P.title ?? {};
  const look = (o: any) => ({ font: o.font, bold: o.bold, italic: o.italic, underline: o.underline });
  if (typeof t.subtitle === 'string' || t.subtitleSize !== undefined) {
    P.subtitle = { ...look(t), show: t.show, text: t.subtitle, case: t.case, size: t.subtitleSize, letterSpacing: t.letterSpacing };
  }
  const f = P.footer;
  if (f && typeof f === 'object') {
    P.credits = { ...look(f), show: f.attribution, text: f.attributionText, size: f.size, offset: f.offset };
    P.date = { ...look(f), show: f.date, text: f.dateText, size: f.size, offset: f.offset };
  }
}

/** Settings saved before the Defaults had a size and Text had a Default: sizes and lettering that match what the Default now gives follow it. */
function upgradeDefaults(saved: any) {
  const same = (a: unknown, b: unknown) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-6 : a === b);
  const lb = saved?.labels;
  if (lb?.style && typeof lb.style === 'object' && !('size' in lb.style)) {
    lb.style.size = DEFAULTS.labels.style.size;
    for (const [k, f] of Object.entries(LABEL_SIZE)) if (lb[k] && same(lb[k].size, lb.style.size * f)) lb[k].size = null;
  }
  const P = saved?.poster;
  if (P && typeof P === 'object' && !P.style) {
    // The title's lettering becomes the Default; each line keeps only what differs from it.
    const t = P.title ?? {};
    const d = DEFAULTS.poster.style;
    const style: any = Object.fromEntries(Object.keys(d).map((f) => [f, f === 'size' ? d.size : (t[f] ?? (d as any)[f])]));
    P.style = style;
    for (const k of Object.keys(TEXT_SIZE) as PosterTextKey[]) {
      const line = P[k];
      if (!line || typeof line !== 'object') continue;
      for (const f of Object.keys(style)) if (same(line[f], f === 'size' ? style.size * TEXT_SIZE[k] : style[f])) line[f] = null;
    }
  }
}

/** Settings saved before the label Default had a font face per group, one Uppercase and one letter spacing: convert them in place. */
function upgradeLabels(saved: any) {
  const lb = saved?.labels;
  if (!lb || typeof lb !== 'object' || lb.style || !('placeFont' in lb)) return;
  const base = parseFace(lb.placeFont ?? 'Old Standard TT Bold');
  const upper = lb.uppercase ?? true;
  lb.style = { font: base.family, bold: base.bold, italic: base.italic, underline: false, case: upper ? 'upper' : 'title', letterSpacing: lb.letterSpacing ?? 0.2 };
  // Streets, hills and places of interest were never set in capitals.
  const set = (k: string, face: string | undefined, asWritten = false) => {
    const f = parseFace(face ?? lb.placeFont ?? 'Old Standard TT Bold');
    lb[k] = {
      ...(lb[k] ?? {}),
      font: f.family === base.family ? null : f.family,
      bold: f.bold === base.bold ? null : f.bold,
      italic: f.italic === base.italic ? null : f.italic,
      underline: null,
      case: asWritten && upper ? 'title' : null,
      letterSpacing: null,
    };
  };
  set('capital', lb.capitalFont);
  set('city', lb.cityFont);
  for (const k of ['town', 'village', 'suburb']) set(k, lb.placeFont);
  for (const k of ['water', 'island']) set(k, lb.waterFont);
  set('peak', lb.waterFont, true);
  set('street', lb.streetFont, true);
  set('poi', lb.poiFont, true);
}

/** The saved settings, or a copy of `start` on the first visit. */
export function loadSettings(start: Settings = DEFAULTS): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      const s = withDefaults(saved);
      if (!saved.template) s.template = ''; // saved before templates were recorded; the caller works it out
      return s;
    }
  } catch {}
  return structuredClone(start);
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {}
}

export function loadPresets(): Record<string, Settings> {
  try {
    const presets: Record<string, Settings> = JSON.parse(localStorage.getItem(PRESETS_KEY) || '{}');
    for (const p of Object.values(presets)) {
      upgradeLabels(p);
      upgradeLabelExtras(p);
      upgradePoster(p);
      upgradePosterText(p);
      upgradeDefaults(p);
    }
    return presets;
  } catch {
    return {};
  }
}

export function savePresets(p: Record<string, Settings>) {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(p));
  } catch {}
}

/** The poster's width and height in the export unit: swapped while it is rotated. */
export function posterSize(s: Settings) {
  return s.export.rotate ? { width: s.export.height, height: s.export.width } : { width: s.export.width, height: s.export.height };
}

export function exportPixels(s: Settings) {
  const perUnit = s.export.unit === 'in' ? s.export.dpi : s.export.dpi / 2.54;
  const { width, height } = posterSize(s);
  return {
    width: Math.round(width * perUnit),
    height: Math.round(height * perUnit),
  };
}
