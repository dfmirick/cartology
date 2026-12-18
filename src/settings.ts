import type { Adjust } from './colors';
import { parseFace } from './fonts';

export type Dash = 'solid' | 'dashed' | 'dotted' | 'dash-dot';
export type Pattern = 'none' | 'hatch' | 'hatch-back' | 'crosshatch' | 'horizontal' | 'vertical' | 'dots' | 'dots-offset' | 'stipple';
export type Detail = 'standard' | 'more' | 'all';
export type LabelCase = 'upper' | 'lower' | 'title' | 'small';
export type BoxShape = 'none' | 'rect' | 'rounded';
type Quality = 0.5 | 0.75 | 1 | 2;
export type Mode = 'original' | 'vintage' | 'preview';
export type ExportFormat = 'png' | 'jpeg' | 'pdf';
type LimitsEdge = 'none' | 'rule' | 'rings' | 'ghost';
export type PosterTextKey = 'title' | 'subtitle' | 'credits' | 'date';
export type PoiGroup = keyof typeof POI_GROUPS;
export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

export interface LineStyle {
  show: boolean;
  color: string;
  width: number;
  opacity: number;
  dash: Dash;
  minzoom: number;
  minWidth: number;
  force: boolean;
}

export interface AreaStyle {
  show: boolean;
  fill: string;
  fillOpacity: number;
  pattern: Pattern;
  patternColor: string;
  patternOpacity: number;
  patternSpacing: number;
  patternWidth: number;
  outline: boolean;
  outlineColor: string;
  outlineWidth: number;
  outlineOpacity: number;
  outlineDash: Dash;
  minzoom: number;
}

interface LabelStyle {
  font: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  case: LabelCase;
  size: number;
  letterSpacing: number;
  curve: number;
  haloWidth: number;
  haloBlur: number;
  haloOpacity: number;
  box: BoxShape;
  boxColor: string;
  boxOpacity: number;
  boxPadding: number;
}

export interface LabelClass {
  show: boolean;
  size: number | null;
  minzoom: number;
  force: boolean;
  font: string | null;
  bold: boolean | null;
  italic: boolean | null;
  underline: boolean | null;
  case: LabelCase | null;
  letterSpacing: number | null;
  curve: number | null;
  haloColor: string | null;
  haloWidth: number | null;
  haloBlur: number | null;
  haloOpacity: number | null;
  box: BoxShape | null;
  boxColor: string | null;
  boxOpacity: number | null;
  boxPadding: number | null;
}

export interface PosterLettering {
  font: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  case: LabelCase;
  size: number;
  letterSpacing: number;
  curve: number;
  box: BoxShape;
  boxColor: string;
  boxOpacity: number;
  boxPadding: number;
}

export type PosterText = { show: boolean; text: string } & { [K in keyof PosterLettering]: PosterLettering[K] | null };

interface Palette {
  paper: string;
  water: string;
  waterLines: string;
  label: string;
  waterLabel: string;
  halo: string;
}

export interface Layers {
  motorway: LineStyle & { double: boolean };
  major: LineStyle;
  tertiary: LineStyle;
  minor: LineStyle;
  service: LineStyle & { driveways: boolean };
  path: LineStyle;
  bridge: LineStyle;
  ferry: LineStyle;
  rail: LineStyle & { ties: boolean };
  waterway: LineStyle & { intermittent: boolean };
  boundary: LineStyle;
  county: LineStyle;
  town: LineStyle;
  runway: LineStyle & { taxiways: boolean };
  building: AreaStyle & { houses: boolean; force: boolean };
  pier: AreaStyle;
  limits: AreaStyle;
  landuse: AreaStyle;
  industrial: AreaStyle;
  park: AreaStyle;
  cemetery: AreaStyle;
  institution: AreaStyle;
  recreation: AreaStyle;
  airport: AreaStyle;
  grass: AreaStyle;
  wood: AreaStyle;
  wetland: AreaStyle;
  bare: AreaStyle;
  roadDetail: Detail;
}

export interface Settings {
  mode: Mode;
  previewQuality: Quality;
  template: string;
  palette: Palette;
  adjust: Adjust;
  water: {
    enabled: boolean;
    inland: boolean;
    fillOpacity: number;
    spacing: number;
    growth: number;
    lineWidth: number;
    rings: number;
    falloff: number;
    opacity: number;
    shoreWidth: number;
    jitter: number;
    jitterScale: number;
  };
  layers: Layers;
  labels: {
    style: LabelStyle;
    framePadding: number;
    maxShift: number;
    padding: number;
    allowOverlap: boolean;
    detail: Detail;
    searchedName: string;
    searchedScale: number;
    capital: LabelClass;
    city: LabelClass;
    town: LabelClass;
    village: LabelClass;
    suburb: LabelClass;
    water: LabelClass;
    street: LabelClass;
    island: LabelClass;
    peak: LabelClass;
    poi: LabelClass;
    poiMarker: boolean;
    poiGroups: Record<PoiGroup, boolean>;
  };
  paper: {
    grain: number;
    grainSize: number;
  };
  export: {
    width: number;
    height: number;
    unit: 'in' | 'cm';
    dpi: number;
    format: ExportFormat;
    rotate: boolean;
  };
  poster: {
    margins: { top: number; bottom: number; left: number; right: number };
    textColor: string;
    style: PosterLettering;
    border: 'none' | 'single' | 'double';
    borderWidth: number;
    title: PosterText & { align: 'left' | 'center' | 'right'; offset: number };
    subtitle: PosterText;
    credits: PosterText & { offset: number };
    date: PosterText & { offset: number };
  };
  target: {
    offset: boolean;
    up: number;
    right: number;
    at: [number, number] | null;
    limits: number[][][][];
    placeOnly: boolean;
    edge: LimitsEdge;
    outside: 'white' | 'paper';
    fitPadding: number;
  };
  view: {
    center: [number, number];
    zoom: number;
    bearing: number;
  };
}

export interface Theme {
  palette: Palette;
  posterText?: string;
  layers: DeepPartial<Layers>;
}

export const DASHES: Dash[] = ['solid', 'dashed', 'dotted', 'dash-dot'];
export const PATTERNS: Pattern[] = ['none', 'hatch', 'hatch-back', 'crosshatch', 'horizontal', 'vertical', 'dots', 'dots-offset', 'stipple'];
export const DETAILS: Detail[] = ['standard', 'more', 'all'];

export const TEXT_SIZE: Record<PosterTextKey, number> = { title: 66 / 13, subtitle: 22 / 13, credits: 1, date: 1 };
export const LABEL_SIZE = { capital: 2.4, city: 1.7, town: 1.4, village: 1, suburb: 0.95, island: 1, peak: 0.85, water: 1.3, street: 0.9, poi: 0.8 } as const;

export const POI_GROUPS = {
  education: ['school', 'college'],
  health: ['hospital'],
  worship: ['place_of_worship'],
  civic: ['town_hall', 'library', 'post', 'police', 'fire_station'],
  culture: ['museum', 'theatre', 'cinema', 'art_gallery', 'attraction', 'monument', 'castle', 'aquarium'],
  parks: ['park', 'garden', 'golf', 'stadium', 'zoo', 'campsite'],
  transport: ['railway', 'ferry_terminal', 'aerialway', 'harbor'],
  commerce: ['shop', 'grocery', 'restaurant', 'cafe', 'bar', 'lodging'],
} as const;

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

const STORAGE_KEY = 'map-art:settings:v2';
const PRESETS_KEY = 'map-art:presets:v2';

const line = (show: boolean, opacity: number, extra: Partial<LineStyle> = {}): LineStyle => ({
  show,
  color: '#000',
  width: 1,
  opacity,
  dash: 'solid',
  minzoom: 0,
  minWidth: 0,
  force: false,
  ...extra,
});

const area = (show: boolean, fillOpacity: number, extra: Partial<AreaStyle> = {}): AreaStyle => ({
  show,
  fill: '#000',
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
  box: null,
  boxColor: null,
  boxOpacity: null,
  boxPadding: null,
  ...look,
});

function themeLayers({ ink, road, landuse, park, wood, building, boundary, river, institution }: { ink: string; road: string; landuse: string; park: string; wood: string; building: string; boundary: string; river: string; institution?: string }): DeepPartial<Layers> {
  const stroke = (color: string) => ({ color });
  const tint = (fill: string, edge = ink) => ({ fill, patternColor: edge, outlineColor: edge });
  return {
    motorway: stroke(road),
    major: stroke(road),
    tertiary: stroke(road),
    minor: stroke(road),
    service: stroke(road),
    path: stroke(road),
    bridge: stroke(ink),
    ferry: stroke(river),
    rail: stroke(ink),
    waterway: stroke(river),
    boundary: stroke(boundary),
    county: stroke(boundary),
    town: stroke(boundary),
    runway: stroke(ink),
    building: tint(building),
    pier: tint(building),
    limits: tint(building, boundary),
    landuse: tint(landuse),
    industrial: tint(landuse),
    park: tint(park),
    cemetery: tint(park),
    institution: tint(institution ?? park),
    recreation: tint(park),
    airport: tint(landuse),
    grass: tint(park),
    wood: tint(wood),
    wetland: tint(park, river),
    bare: tint(landuse),
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

export function merge<T>(base: T, over: unknown): T {
  if (!isRecord(base)) return (over === undefined || isRecord(over) || (base !== null && over !== null && typeof over !== typeof base) ? base : over) as T;
  const out: Record<string, unknown> = { ...base };
  if (over && typeof over === 'object') {
    for (const [key, value] of Object.entries(over)) if (Object.hasOwn(out, key)) out[key] = merge(out[key], value);
  }
  return out as T;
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

export function applyTheme(s: Settings, theme: Theme): Settings {
  return {
    ...s,
    palette: { ...theme.palette },
    layers: merge(s.layers, theme.layers),
    poster: { ...s.poster, textColor: theme.posterText ?? theme.palette.label },
  };
}

const BASE_LAYERS: Layers = {
  motorway: { ...line(true, 1), double: true },
  major: line(true, 0.95),
  tertiary: line(true, 0.9, { width: 0.75 }),
  minor: line(true, 0.8, { minWidth: 0.35 }),
  service: { ...line(true, 0.6, { minzoom: 13 }), driveways: false },
  path: line(false, 0.6, { dash: 'dotted', minzoom: 13 }),
  bridge: line(true, 0.85, { width: 0.6, minzoom: 12 }),
  ferry: line(true, 0.6, { dash: 'dashed', minzoom: 9 }),
  rail: { ...line(true, 0.9), ties: true },
  waterway: { ...line(true, 0.9), intermittent: true },
  boundary: line(true, 0.6, { width: 1.4 }),
  county: line(true, 0.6, { dash: 'dashed' }),
  town: line(true, 0.6, { dash: 'dash-dot', width: 0.8 }),
  runway: { ...line(true, 0.8, { minzoom: 10 }), taxiways: true },
  building: { ...area(true, 0.55, { outline: true, outlineWidth: 0.4, outlineOpacity: 0.7, minzoom: 13 }), houses: true, force: false },
  pier: area(true, 0.45, { outline: true, outlineWidth: 0.5, outlineOpacity: 0.8, minzoom: 12 }),
  limits: area(false, 0.3, { outline: true, outlineWidth: 0.8, outlineOpacity: 0.7, outlineDash: 'dash-dot' }),
  landuse: area(true, 0.32, { pattern: 'hatch', patternOpacity: 0.14, patternSpacing: 3 }),
  industrial: area(true, 0.3, { pattern: 'crosshatch', patternOpacity: 0.15, patternSpacing: 4 }),
  park: area(true, 0.6, { outline: true, outlineDash: 'dotted', outlineOpacity: 0.5, minzoom: 0 }),
  cemetery: area(true, 0.6, { pattern: 'dots-offset', patternOpacity: 0.3, patternSpacing: 6, outline: true, outlineOpacity: 0.5, minzoom: 12 }),
  institution: area(true, 0.75, { outline: true, outlineWidth: 0.5, outlineOpacity: 0.45 }),
  recreation: area(true, 0.5, { outline: true, outlineDash: 'dotted', outlineOpacity: 0.4, minzoom: 12 }),
  airport: area(true, 0.35, { pattern: 'dots-offset', patternOpacity: 0.25, patternSpacing: 5, minzoom: 9 }),
  grass: area(true, 0.35),
  wood: area(true, 0.45, { pattern: 'stipple', patternOpacity: 0.35, patternSpacing: 5, patternWidth: 0.7 }),
  wetland: area(true, 0.3, { pattern: 'dots', patternOpacity: 0.45, patternSpacing: 4, patternWidth: 0.8 }),
  bare: area(true, 0.15, { pattern: 'stipple', patternOpacity: 0.4, patternSpacing: 4, patternWidth: 0.6 }),
  roadDetail: 'standard',
};

const ITALIC: Partial<LabelClass> = { font: 'IM Fell English', bold: false, italic: true };
const FOLLOW: PosterText = { show: true, text: '', font: null, bold: null, italic: null, underline: null, case: null, size: null, letterSpacing: null, curve: null, box: null, boxColor: null, boxOpacity: null, boxPadding: null };
const HIGHLIGHT = '#f3d36b';
const FOOTER_TEXT: PosterText = { ...FOLLOW, font: 'IM Fell English', bold: false, italic: true, case: 'title', letterSpacing: 0 };

export const DEFAULTS: Settings = {
  mode: 'vintage',
  previewQuality: 1,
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
    style: { font: 'Old Standard TT', bold: true, italic: false, underline: false, case: 'upper', size: 10, letterSpacing: 0.2, curve: 0, haloWidth: 1.5, haloBlur: 0, haloOpacity: 1, box: 'none', boxColor: HIGHLIGHT, boxOpacity: 0.85, boxPadding: 2 },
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
    village: label(false, 9),
    suburb: label(false, 11),
    water: label(false, 0, ITALIC),
    street: label(false, 13, { font: 'IM Fell DW Pica', bold: false, case: 'title' }),
    island: label(false, 10, ITALIC),
    peak: label(false, 11, { ...ITALIC, case: 'title' }),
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
    style: { font: 'Old Standard TT', bold: true, italic: false, underline: false, case: 'upper', size: 13, letterSpacing: 0.35, curve: 0, box: 'none', boxColor: HIGHLIGHT, boxOpacity: 0.85, boxPadding: 3 },
    title: { ...FOLLOW, align: 'center', offset: 0 },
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

function upgradeLabelFonts(labels: any) {
  if (!labels || typeof labels !== 'object' || labels.style || !('placeFont' in labels)) return;
  const placeFont = labels.placeFont ?? 'Old Standard TT Bold';
  const base = parseFace(placeFont);
  const upper = labels.uppercase ?? true;
  labels.style = { font: base.family, bold: base.bold, italic: base.italic, underline: false, case: upper ? 'upper' : 'title', letterSpacing: labels.letterSpacing ?? 0.2 };
  const set = (key: string, face: string | undefined, asWritten = false) => {
    const f = parseFace(face ?? placeFont);
    labels[key] = {
      ...labels[key],
      font: f.family === base.family ? null : f.family,
      bold: f.bold === base.bold ? null : f.bold,
      italic: f.italic === base.italic ? null : f.italic,
      underline: null,
      case: asWritten && upper ? 'title' : null,
      letterSpacing: null,
    };
  };
  set('capital', labels.capitalFont);
  set('city', labels.cityFont);
  for (const key of ['town', 'village', 'suburb']) set(key, labels.placeFont);
  for (const key of ['water', 'island']) set(key, labels.waterFont);
  set('peak', labels.waterFont, true);
  set('street', labels.streetFont, true);
  set('poi', labels.poiFont, true);
}

function upgradeLabelExtras(labels: any) {
  if (!labels?.style || typeof labels !== 'object' || 'curve' in labels.style) return;
  const place = labels.placeCurve ?? 0;
  const water = labels.waterCurve ?? 0;
  Object.assign(labels.style, { curve: place, haloWidth: labels.haloWidth ?? 1.5, haloBlur: labels.haloBlur ?? 0, haloOpacity: labels.haloOpacity ?? 1 });
  for (const key of ['water', 'island']) if (labels[key]) labels[key].curve = water === place ? null : water;
  if (labels.peak && place) labels.peak.curve = 0;
}

function upgradePosterFonts(poster: any) {
  for (const key of ['title', 'footer']) {
    const text = poster?.[key];
    if (!text || typeof text !== 'object' || typeof text.font !== 'string' || 'bold' in text) continue;
    const f = parseFace(text.font);
    Object.assign(text, { font: f.family, bold: f.bold, italic: f.italic, underline: false });
    if (key === 'title') text.case = text.uppercase === false ? 'title' : 'upper';
  }
}

function upgradePosterLines(poster: any) {
  if (!poster || typeof poster !== 'object' || (poster.subtitle && typeof poster.subtitle === 'object')) return;
  const look = (o: any) => ({ font: o.font, bold: o.bold, italic: o.italic, underline: o.underline });
  const title = poster.title ?? {};
  if (typeof title.subtitle === 'string' || title.subtitleSize !== undefined) {
    poster.subtitle = { ...look(title), show: title.show, text: title.subtitle, case: title.case, size: title.subtitleSize, letterSpacing: title.letterSpacing };
  }
  const footer = poster.footer;
  if (footer && typeof footer === 'object') {
    poster.credits = { ...look(footer), show: footer.attribution, text: footer.attributionText, size: footer.size, offset: footer.offset };
    poster.date = { ...look(footer), show: footer.date, text: footer.dateText, size: footer.size, offset: footer.offset };
  }
}

const same = (a: unknown, b: unknown) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-6 : a === b);

function upgradeLabelSizes(labels: any) {
  if (!labels?.style || typeof labels.style !== 'object' || 'size' in labels.style) return;
  labels.style.size = DEFAULTS.labels.style.size;
  for (const [key, scale] of Object.entries(LABEL_SIZE)) if (labels[key] && same(labels[key].size, labels.style.size * scale)) labels[key].size = null;
}

function upgradePosterStyle(poster: any) {
  if (!poster || typeof poster !== 'object' || poster.style) return;
  const title = poster.title ?? {};
  const style = Object.fromEntries(Object.entries(DEFAULTS.poster.style).map(([field, value]) => [field, field === 'size' ? value : (title[field] ?? value)]));
  poster.style = style;
  for (const [key, scale] of Object.entries(TEXT_SIZE)) {
    const text = poster[key];
    if (!text || typeof text !== 'object') continue;
    for (const field of Object.keys(style)) if (same(text[field], field === 'size' ? style.size * scale : style[field])) text[field] = null;
  }
}

function upgrade(saved: any) {
  const labels = saved?.labels;
  const poster = saved?.poster;
  upgradeLabelFonts(labels);
  upgradeLabelExtras(labels);
  upgradePosterFonts(poster);
  upgradePosterLines(poster);
  upgradeLabelSizes(labels);
  upgradePosterStyle(poster);
}

export function withDefaults(partial: unknown): Settings {
  upgrade(partial);
  return merge(structuredClone(DEFAULTS), partial);
}

export function hasSavedSettings(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function loadSettings(start: Settings = DEFAULTS): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      const settings = withDefaults(saved);
      if (!saved.template) settings.template = '';
      return settings;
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
    const presets = JSON.parse(localStorage.getItem(PRESETS_KEY) || '{}');
    for (const preset of Object.values(presets)) upgrade(preset);
    return presets;
  } catch {
    return {};
  }
}

export function savePresets(p: Record<string, Settings>) {
  try {
    localStorage.setItem(PRESETS_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}

export function posterSize(s: Settings) {
  const { width, height, rotate } = s.export;
  return rotate ? { width: height, height: width } : { width, height };
}

export function exportPixels(s: Settings) {
  const perUnit = s.export.unit === 'in' ? s.export.dpi : s.export.dpi / 2.54;
  const { width, height } = posterSize(s);
  return { width: Math.round(width * perUnit), height: Math.round(height * perUnit) };
}
