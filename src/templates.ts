import { DEFAULTS, THEMES, applyTheme, merge, type AreaStyle, type DeepPartial, type Layers, type PosterLettering, type PosterText, type Settings, type Theme } from './settings';

// Built-in starting points. A template is a colour theme plus overrides on the
// defaults; applying one keeps the place, the poster size and the title text.

interface Template {
  description: string;
  theme: Theme;
  settings: DeepPartial<Settings>;
}

const AREAS = ['building', 'pier', 'landuse', 'industrial', 'park', 'cemetery', 'institution', 'recreation', 'airport', 'grass', 'wood', 'wetland', 'bare'] as const;

/** Layer overrides with `common` applied to every area layer underneath its own overrides. */
function withAreas(common: DeepPartial<AreaStyle>, layers: DeepPartial<Layers> = {}): DeepPartial<Layers> {
  const out: Record<string, unknown> = { ...layers };
  for (const k of AREAS) out[k] = { ...common, ...layers[k] };
  return out as DeepPartial<Layers>;
}

const INK_TRACE: Theme = {
  palette: { paper: '#f2f0e9', water: '#f2f0e9', waterLines: '#161616', label: '#111111', waterLabel: '#1c1c1c', halo: '#f2f0e9' },
  layers: THEMES['Monochrome Ink'].layers,
};

// Measured from a reference export (Stoneham, 18x24 in at 300 DPI): Monochrome Ink with sepia boundaries.
const TOWN_PLAN: Theme = THEMES['Monochrome Ink'];

// Water names, islands and hills in a family's italic.
const italicIn = (font: string) => Object.fromEntries((['water', 'island', 'peak'] as const).map((k) => [k, { font }]));
// The title and subtitle follow the Text Default, so a template letters them there, the title at its own size if given; the credits and the date share a look of their own.
const titled = (look: DeepPartial<PosterLettering>, size?: number) => ({ style: look, ...(size ? { title: { size } } : {}) });
const footed = (look: DeepPartial<PosterText>) => ({ credits: look, date: look });
// Boundaries keep Sepia 1875's brown, at every admin level, in the old single dash-dot rule.
const PLAN_BOUNDARY = { color: '#5e4c37', opacity: 0.85, dash: 'dash-dot' as const };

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
        ...titled({ font: 'IM Fell English', bold: false, case: 'title', letterSpacing: 0.05 }, 60),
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
        ...titled({ bold: false, letterSpacing: 0.6 }, 54),
        ...footed({ font: 'Old Standard TT' }),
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
        ...titled({ bold: false, case: 'title', letterSpacing: 0.1 }, 58),
        ...footed({ font: 'Old Standard TT' }),
      },
    },
  },

  'Ink Trace': {
    description: 'A pen tracing on vellum, with black outlines only, no tints and hand-wobbled rings.',
    theme: INK_TRACE,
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
        ...titled({ font: 'IM Fell DW Pica', bold: false, letterSpacing: 0.4 }),
        ...footed({ font: 'IM Fell DW Pica' }),
      },
    },
  },

  'Town Plan': {
    description: 'A suburban town plan with black streets, grey house blocks, sepia dash-dot town lines, tight fading rings and no title.',
    theme: TOWN_PLAN,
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
        ...footed({ size: 14 }),
      },
    },
  },
};

/** The template new users start from. */
export const START_TEMPLATE = 'Ink Trace';

/** Applies a template to the defaults, keeping what is about the place and the print rather than the look. */
export function applyTemplate(current: Settings, name: string): Settings {
  const t = TEMPLATES[name];
  const next = merge(applyTheme(structuredClone(DEFAULTS), t.theme), t.settings);
  next.template = name;
  next.mode = current.mode;
  next.previewQuality = current.previewQuality;
  next.view = current.view;
  next.target = current.target;
  next.export = current.export;
  next.labels.searchedName = current.labels.searchedName;
  next.poster.title.text = current.poster.title.text;
  next.poster.subtitle.text = current.poster.subtitle.text;
  next.poster.credits.text = current.poster.credits.text;
  next.poster.date.text = current.poster.date.text;
  return next;
}

const cache = new Map<string, Settings>();
/** What a reset returns to: the template's own values on the base defaults (unknown names fall back to the base). */
export function templateDefaults(name: string): Settings {
  if (!TEMPLATES[name]) return DEFAULTS;
  if (!cache.has(name)) cache.set(name, applyTemplate(structuredClone(DEFAULTS), name));
  return cache.get(name)!;
}

/** First-visit settings: the base defaults with the starting template applied. */
export function startSettings(): Settings {
  return structuredClone(templateDefaults(START_TEMPLATE));
}

/** The colours a template's swatch shows: paper, water, and the ink of its lines and labels. */
export function templateColours(name: string): { paper: string; water: string; ink: string } {
  const p = TEMPLATES[name].theme.palette;
  return { paper: p.paper, water: p.water, ink: p.label };
}

// The look, not the place or the print: what a template sets.
const LOOK: (keyof Settings)[] = ['palette', 'adjust', 'water', 'paper', 'layers', 'labels', 'poster'];

function leaves(o: unknown, prefix = '', out = new Map<string, unknown>()) {
  if (o && typeof o === 'object' && !Array.isArray(o)) for (const [k, v] of Object.entries(o)) leaves(v, `${prefix}.${k}`, out);
  else out.set(prefix, JSON.stringify(o));
  return out;
}

/** The template whose values the settings share most, for settings saved without one. */
export function closestTemplate(s: Settings): string {
  const mine = leaves(Object.fromEntries(LOOK.map((k) => [k, s[k]])));
  let best = START_TEMPLATE, bestSame = -1;
  for (const name of Object.keys(TEMPLATES)) {
    const d = templateDefaults(name);
    const theirs = leaves(Object.fromEntries(LOOK.map((k) => [k, d[k]])));
    let same = 0;
    for (const [k, v] of mine) if (theirs.get(k) === v) same++;
    if (same > bestSame) [best, bestSame] = [name, same];
  }
  return best;
}
