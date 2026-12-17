import { DEFAULTS, THEMES, applyTheme, merge, type AreaStyle, type DeepPartial, type Layers, type PosterLettering, type PosterText, type Settings, type Theme } from './settings';

interface Template {
  description: string;
  theme: Theme;
  settings: DeepPartial<Settings>;
}

const AREAS = ['building', 'pier', 'landuse', 'industrial', 'park', 'cemetery', 'institution', 'recreation', 'airport', 'grass', 'wood', 'wetland', 'bare'] as const;

const LOOK: (keyof Settings)[] = ['palette', 'adjust', 'water', 'paper', 'layers', 'labels', 'poster'];

const PLAN_BOUNDARY = { color: '#5e4c37', opacity: 0.85, dash: 'dash-dot' as const };

function withAreas(common: DeepPartial<AreaStyle>, layers: DeepPartial<Layers>): DeepPartial<Layers> {
  const out: Record<string, unknown> = { ...layers };
  for (const area of AREAS) out[area] = { ...common, ...layers[area] };
  return out as DeepPartial<Layers>;
}

const italicIn = (font: string) => Object.fromEntries((['water', 'island', 'peak'] as const).map((key) => [key, { font }]));

const lettering = (style: DeepPartial<PosterLettering>, titleSize?: number) => ({ style, ...(titleSize ? { title: { size: titleSize } } : {}) });

const footers = (look: DeepPartial<PosterText>) => ({ credits: look, date: look });

export const TEMPLATES: Record<string, Template> = {
  'Boston 1875': {
    description: 'The reference map, with sepia paper, dense shoreline rings and uppercase serif towns.',
    theme: THEMES['Sepia 1875'],
    settings: {},
  },

  'Admiralty Chart': {
    description: 'A coastal survey with many even rings far offshore, quiet land and italic water names.',
    theme: THEMES['Nautical Chart'],
    settings: {
      water: { spacing: 1.5, growth: 1.012, rings: 80, falloff: 0.55, opacity: 0.8, lineWidth: 0.35, jitter: 0.1 },
      layers: withAreas({ fillOpacity: 0.25, pattern: 'none' }, {
        minor: { opacity: 0.45 },
        service: { show: false },
        building: { show: false },
        rail: { ties: false, opacity: 0.6 },
        boundary: { show: false },
        county: { show: false },
        town: { show: false },
      }),
      labels: {
        style: { font: 'IM Fell English', bold: false, case: 'title', letterSpacing: 0.08 },
        water: { size: 17 },
        island: { size: 12 },
        village: { show: false },
        poi: { show: false },
      },
      paper: { grain: 0.35 },
      poster: {
        border: 'double',
        ...lettering({ font: 'IM Fell English', bold: false, case: 'title', letterSpacing: 0.05 }, 60),
      },
    },
  },

  Blueprint: {
    description: 'Light ink on blue paper, with outlines instead of fills, even rings and no wobble.',
    theme: THEMES['Faded Blueprint'],
    settings: {
      water: { spacing: 3, growth: 1, rings: 18, falloff: 0.4, lineWidth: 0.35, jitter: 0, shoreWidth: 0.8 },
      layers: withAreas({ fillOpacity: 0, pattern: 'none', outline: true, outlineWidth: 0.4, outlineOpacity: 0.55, outlineDash: 'solid' }, {
        motorway: { double: true },
        rail: { ties: true },
        boundary: { dash: 'dashed' },
        county: { dash: 'dashed' },
        town: { dash: 'dashed' },
      }),
      labels: {
        style: { bold: false, letterSpacing: 0.35, haloWidth: 1 },
        ...italicIn('Old Standard TT'),
      },
      paper: { grain: 0.12 },
      poster: {
        border: 'single',
        ...lettering({ bold: false, letterSpacing: 0.6 }, 54),
        ...footers({ font: 'Old Standard TT' }),
      },
    },
  },

  'Hand-tinted Atlas': {
    description: 'Watercolour washes on parks, districts and water, with a coloured boundary.',
    theme: THEMES['Antique Atlas'],
    settings: {
      water: { spacing: 2.2, growth: 1.09, rings: 18, falloff: 1.2, jitter: 0.15 },
      layers: withAreas({ pattern: 'none' }, {
        park: { fillOpacity: 0.85 },
        cemetery: { fillOpacity: 0.85 },
        institution: { fillOpacity: 0.85 },
        recreation: { fillOpacity: 0.7 },
        landuse: { fillOpacity: 0.55 },
        industrial: { fillOpacity: 0.5 },
        wood: { fillOpacity: 0.7 },
        building: { fillOpacity: 0.7 },
        boundary: { width: 2.2, opacity: 0.85, dash: 'dash-dot' },
        county: { width: 1.3, opacity: 0.85, dash: 'dash-dot' },
        town: { width: 1.3, opacity: 0.85, dash: 'dash-dot' },
      }),
      labels: {
        style: { bold: false },
        capital: { bold: true },
        city: { bold: true },
        ...italicIn('Old Standard TT'),
      },
      poster: {
        border: 'single',
        ...lettering({ bold: false, case: 'title', letterSpacing: 0.1 }, 58),
        ...footers({ font: 'Old Standard TT' }),
      },
    },
  },

  'Ink Trace': {
    description: 'A pen tracing on vellum, with black outlines only, no tints and hand-wobbled rings.',
    theme: {
      palette: { paper: '#f2f0e9', water: '#f2f0e9', waterLines: '#161616', label: '#111111', waterLabel: '#1c1c1c', halo: '#f2f0e9' },
      layers: THEMES['Monochrome Ink'].layers,
    },
    settings: {
      water: { fillOpacity: 0, spacing: 2, growth: 1.04, rings: 32, falloff: 0.9, lineWidth: 0.35, shoreWidth: 0.9, jitter: 0.35 },
      layers: withAreas({ fillOpacity: 0, pattern: 'none', outline: true, outlineWidth: 0.45, outlineOpacity: 0.85, outlineDash: 'solid' }, {
        park: { outlineDash: 'dotted' },
        cemetery: { outlineDash: 'dotted' },
        recreation: { outlineDash: 'dotted' },
        wood: { pattern: 'stipple', patternOpacity: 0.35, patternSpacing: 6, outline: false },
        landuse: { show: false },
        grass: { show: false },
        motorway: { double: true, width: 0.85 },
        major: { width: 0.85 },
        minor: { width: 0.85, opacity: 0.85 },
        rail: { ties: true },
      }),
      labels: {
        style: { font: 'Jost', bold: false, haloWidth: 1.2 },
        ...italicIn('IM Fell DW Pica'),
      },
      paper: { grain: 0.1 },
      poster: {
        border: 'single',
        borderWidth: 0.75,
        ...lettering({ font: 'IM Fell DW Pica', bold: false, letterSpacing: 0.4 }),
        ...footers({ font: 'IM Fell DW Pica' }),
      },
    },
  },

  'Town Plan': {
    description: 'A suburban town plan with black streets, grey house blocks, sepia dash-dot town lines, tight fading rings and no title.',
    theme: THEMES['Monochrome Ink'],
    settings: {
      water: { spacing: 1.2, growth: 1.05, rings: 22, falloff: 3.3 },
      layers: {
        boundary: { ...PLAN_BOUNDARY, width: 1.4 },
        county: { ...PLAN_BOUNDARY, width: 0.8 },
        town: { ...PLAN_BOUNDARY, width: 0.8 },
        tertiary: { width: 1, opacity: 0.95 },
        service: { driveways: true },
        bridge: { show: false },
        ferry: { show: false },
        pier: { show: false },
        bare: { show: false },
        waterway: { intermittent: false },
        cemetery: { pattern: 'none', outlineDash: 'dotted', minzoom: 0 },
        building: { minzoom: 12, outlineWidth: 0.2 },
      },
      labels: {
        style: { letterSpacing: 0 },
        framePadding: 8,
        town: { size: 12 },
        village: { show: false },
        suburb: { show: false },
        peak: { show: false },
      },
      poster: {
        margins: { top: 1, bottom: 1, left: 1, right: 1 },
        border: 'double',
        borderWidth: 1,
        title: { show: false },
        subtitle: { show: false },
        ...footers({ size: 14 }),
      },
    },
  },
};

const START_TEMPLATE = 'Ink Trace';

const cache = new Map<string, Settings>();

function leaves(o: unknown, prefix = '', out = new Map<string, unknown>()) {
  if (o && typeof o === 'object' && !Array.isArray(o)) for (const [k, v] of Object.entries(o)) leaves(v, `${prefix}.${k}`, out);
  else out.set(prefix, JSON.stringify(o));
  return out;
}

const lookLeaves = (s: Settings) => leaves(Object.fromEntries(LOOK.map((k) => [k, s[k]])));

export function applyTemplate(current: Settings, name: string): Settings {
  const template = TEMPLATES[name];
  const next = merge(applyTheme(structuredClone(DEFAULTS), template.theme), template.settings);
  Object.assign(next, { template: name, mode: current.mode, previewQuality: current.previewQuality, view: current.view, target: current.target, export: current.export });
  next.labels.searchedName = current.labels.searchedName;
  for (const key of ['title', 'subtitle', 'credits', 'date'] as const) next.poster[key].text = current.poster[key].text;
  return next;
}

export function templateDefaults(name: string): Settings {
  if (!TEMPLATES[name]) return DEFAULTS;
  const settings = cache.get(name) ?? applyTemplate(structuredClone(DEFAULTS), name);
  cache.set(name, settings);
  return settings;
}

export function startSettings(): Settings {
  return structuredClone(templateDefaults(START_TEMPLATE));
}

export function templateColours(name: string): { paper: string; water: string; ink: string } {
  const { paper, water, label } = TEMPLATES[name].theme.palette;
  return { paper, water, ink: label };
}

export function closestTemplate(s: Settings): string {
  const mine = lookLeaves(s);
  let best = START_TEMPLATE;
  let bestShared = -1;
  for (const name of Object.keys(TEMPLATES)) {
    const theirs = lookLeaves(templateDefaults(name));
    let shared = 0;
    for (const [path, value] of mine) if (theirs.get(path) === value) shared++;
    if (shared > bestShared) [best, bestShared] = [name, shared];
  }
  return best;
}
