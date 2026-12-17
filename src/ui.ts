// A small declarative control panel: each control binds to a dotted path in Settings.

import { DASHES, PATTERNS, type AreaStyle, type LabelCase, type LineStyle, type Settings } from './settings';
import { ICONS, icon } from './icons';
import { defaultSize, defaultSpacing, type LabelKey } from './labels/style';

export type ChangeKind = 'style' | 'water' | 'mask' | 'grain' | 'frame' | 'palette' | 'mode' | 'quality' | 'target' | 'none';

type Path = string;
type Text = string | (() => string);
/** A select option: a value shown as is (capitalised), or a value with its own label. */
export type Option = string | [value: string, label: string];

export type Control =
  | { type: 'color'; path: Path; label: string }
  | { type: 'range'; path: Path; label: string; min: number; max: number; step: number; unit?: Text }
  | { type: 'number'; path: Path; label: string; min?: number; max?: number; step?: number; unit?: Text }
  | { type: 'toggle'; path: Path; label: string; hint?: Hint } // hint: an info icon left of the box
  | { type: 'select'; path: Path; label: string; options: Option[] | (() => Option[]) }
  | { type: 'line'; path: Path; label: string; extras?: Control[]; force?: ForceInfo } // force: offers Force show
  | { type: 'area'; path: Path; label: string; note?: Text; extras?: Control[] }
  | { type: 'text'; path: Path; label: string; placeholder?: Text }
  | { type: 'labelClass'; path: Path; label: string; fonts: () => string[]; force?: ForceInfo }
  | { type: 'labelDefault'; path: Path; fonts: () => string[] } // the lettering every label class follows
  | { type: 'heading'; text: string }
  | { type: 'note'; text: Text }
  | { type: 'group'; label: string; controls: Control[]; show?: Path; cls?: string } // show: a visibility checkbox, as on a layer
  // A number that follows a Default (shown greyed, from fallback) until it is set here; reset follows again.
  | { type: 'inherit'; path: Path; label: string; step: number; unit?: string; min?: number; max?: number; fallback: () => number }
  // Lettering of the object at path (fields font, bold, italic, underline, case), as for labels.
  | { type: 'font'; path: Path; fonts: () => string[] }
  | { type: 'textStyle'; path: Path }
  | { type: 'textCase'; path: Path }
  | { type: 'custom'; render: () => HTMLElement }
  | { type: 'when'; test: () => boolean; controls: Control[]; mute?: boolean }; // shown only while test holds; with mute, always shown but muted and inert otherwise

/** A toggle's info icon: faded with its note, or yellow while it has advice, when a click takes it. */
export interface Hint {
  text: Text;
  hot: () => boolean;
  act: () => void;
}

/** Force show's info icon: its note, why it turned itself off (null while it hasn't), and the way back. */
export interface ForceInfo {
  note: Text;
  off: () => string | null;
  restore: () => void; // after it turned off: go to the furthest-out zoom it works at
}

export interface Section {
  group: string; // sections sharing a group sit under one heading
  title: string;
  icon: string; // an ICONS path
  open?: boolean;
  controls: Control[];
}

function getPath(obj: unknown, path: Path): any {
  return path.split('.').reduce((o: any, k) => o?.[k], obj);
}

export function setPath(obj: unknown, path: Path, value: unknown) {
  const keys = path.split('.');
  const last = keys.pop()!;
  const target = keys.reduce((o: any, k) => o[k], obj);
  target[last] = value;
}

function kindFor(path: Path): ChangeKind {
  if (path === 'mode') return 'mode';
  if (path === 'previewQuality') return 'quality';
  if (path === 'water.inland') return 'mask';
  if (path === 'target.offset' || path === 'target.up' || path === 'target.right') return 'target';
  if (path.startsWith('target.')) return 'frame'; // Place only and its options refit and redraw the map area
  if (path.startsWith('palette.') || path.startsWith('adjust.')) return 'palette';
  if (path.startsWith('water.')) return 'water';
  if (path.startsWith('layers.') || path.startsWith('labels.')) return 'style';
  if (path.startsWith('paper.')) return 'grain';
  if (path.startsWith('export.') || path.startsWith('poster.')) return 'frame';
  return 'none';
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, any> = {}, ...children: (Node | string)[]) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) (e as any)[k.toLowerCase()] = v;
    else if (v !== undefined) e.setAttribute(k, String(v));
  }
  e.append(...children);
  return e;
}

const textOf = (t: Text | undefined) => (typeof t === 'function' ? t() : (t ?? ''));

const decimals = (step: number) => (step >= 1 ? 0 : Math.min(3, Math.max(0, -Math.floor(Math.log10(step)))));
// Fixed places for values set in steps (0.35, 2.10); exact values otherwise (18, 0.25).
const fmt = (v: number, places?: number) => (places === undefined ? String(+v.toFixed(4)) : v.toFixed(places));

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const optionLabel = (v: string) => (v ? v[0].toUpperCase() + v.slice(1).replace(/-/g, ' ') : v);
const normOptions = (opts: Option[]): [string, string][] => opts.map((o) => (Array.isArray(o) ? o : [o, optionLabel(o)]));

/** One settings row: label, reset button (or an empty slot), control. */
export function row(label: string, reset: HTMLElement | null, control: HTMLElement) {
  return el('div', { class: 'row' }, el('span', { class: 'row-label' }, label), reset ?? el('span'), control);
}

/** A select in the panel's boxed style, with its own down arrow. */
export function selectBox(select: HTMLSelectElement) {
  return el('span', { class: 'box select' }, select, icon(ICONS.down));
}

/** Content that slides open and shut; closed content is inert, so it can't be focused or read. */
function foldable(content: HTMLElement, id?: string) {
  const el_ = el('div', { class: 'fold', id }, el('div', { class: 'fold-inner' }, content));
  const set = (open: boolean) => {
    el_.classList.toggle('open', open);
    el_.inert = !open;
  };
  set(false);
  return { el: el_, set, isOpen: () => el_.classList.contains('open') };
}

const ARROW_STEP = 0.05;
const STEP_UP = '<svg aria-hidden="true" width="7" height="7" viewBox="0 0 8 8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 5.25L4 3.25l2 2"/></svg>';
const STEP_DOWN = '<svg aria-hidden="true" width="7" height="7" viewBox="0 0 8 8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 2.75l2 2 2-2"/></svg>';

/**
 * A boxed number field with an optional unit and up/down arrows on its right edge.
 * The arrows and the arrow keys step by `step`, or by 0.05 where `step` is in hundredths
 * (Shift for ×10); holding an arrow repeats. Typed values keep the finer precision.
 * Stepping stops at `min`/`max`, though a typed value may go past them.
 */
export function numberBox(opts: { label: string; step?: number; places?: number; unit?: Text; min?: number; max?: number; read: () => number; write: (v: number) => void; valid?: (v: number) => boolean }) {
  const input = el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', 'aria-label': opts.label }) as HTMLInputElement;
  const unit = el('span', { class: 'unit', 'aria-hidden': 'true' });
  const ok = (v: number) => Number.isFinite(v) && (opts.valid?.(v) ?? true);
  const current = () => {
    const typed = parseFloat(input.value);
    return Number.isFinite(typed) ? typed : opts.read();
  };
  // Hundredths are too fine to click through, so the arrows move those in twentieths.
  const step = opts.step !== undefined && opts.step >= 0.01 && opts.step < ARROW_STEP ? ARROW_STEP : (opts.step ?? 1);
  // The value one step up (dir 1) or down (-1), or null when that way is closed.
  const next = (from: number, dir: 1 | -1, times = 1) => {
    const bound = dir > 0 ? opts.max : opts.min;
    if (bound !== undefined && (dir > 0 ? from >= bound : from <= bound)) return null;
    let v = +(from + dir * step * times).toFixed(6);
    if (bound !== undefined && (dir > 0 ? v > bound : v < bound)) v = bound;
    return ok(v) ? v : null;
  };
  const stepBy = (dir: 1 | -1, shift: boolean) => {
    const v = next(current(), dir, shift ? 10 : 1);
    if (v === null) return false;
    input.value = fmt(v, opts.places);
    opts.write(v);
    return true;
  };
  const arrow = (dir: 1 | -1) => {
    const b = el('button', { type: 'button', class: 'step', tabindex: '-1', title: dir > 0 ? 'Up one step' : 'Down one step', 'aria-label': `${dir > 0 ? 'Increase' : 'Decrease'} ${opts.label}` });
    b.innerHTML = dir > 0 ? STEP_UP : STEP_DOWN;
    // Hold to repeat: a pause, then steady steps that speed up after half a second.
    let timer = 0;
    const stop = () => clearTimeout(timer);
    b.onpointerdown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); // keep focus where it is, so typing carries on
      try {
        b.setPointerCapture(e.pointerId);
      } catch {
        // no live pointer to capture; pointerleave below still ends the repeat
      }
      if (!stepBy(dir, e.shiftKey)) return;
      const started = performance.now();
      const repeat = () => {
        if (!stepBy(dir, e.shiftKey)) return;
        timer = window.setTimeout(repeat, performance.now() - started > 900 ? 40 : 90);
      };
      timer = window.setTimeout(repeat, 400);
    };
    b.onpointerup = b.onpointercancel = b.onlostpointercapture = b.onpointerleave = stop;
    b.onclick = (e) => e.preventDefault(); // the label would otherwise pass the click on to the input
    return b;
  };
  const up = arrow(1);
  const down = arrow(-1);
  const sync = () => {
    if (document.activeElement !== input) input.value = fmt(opts.read(), opts.places);
    unit.textContent = textOf(opts.unit);
    const v = current();
    up.disabled = next(v, 1) === null;
    down.disabled = next(v, -1) === null;
  };
  input.oninput = () => {
    const v = parseFloat(input.value);
    if (input.value.trim() !== '' && ok(v)) opts.write(v);
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') input.blur();
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    stepBy(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey);
  };
  input.onblur = sync;
  sync();
  return { box: el('label', { class: 'box num' }, input, unit, el('span', { class: 'steps' }, up, down)), sync };
}

// ---- layer swatches: the layer's fill, a sample of its pattern or line, on the paper ----

const svgUrl = (body: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="22" height="14" viewBox="0 0 22 14">${body}</svg>`)}")`;

function patternSample(pattern: string, color: string, opacity: number) {
  const st = `stroke="${color}" stroke-width=".6" opacity="${opacity}"`;
  const lines = (f: (i: number) => string, n: number) => Array.from({ length: n }, (_, i) => `<path d="${f(i)}" ${st}/>`).join('');
  const dots = (f: (i: number) => [number, number], n: number) => Array.from({ length: n }, (_, i) => f(i)).map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".6" fill="${color}" opacity="${opacity}"/>`).join('');
  const hatch = lines((i) => `M${-12 + i * 3} 14L${2 + i * 3} 0`, 12);
  const back = lines((i) => `M${-12 + i * 3} 0L${2 + i * 3} 14`, 12);
  switch (pattern) {
    case 'hatch': return hatch;
    case 'hatch-back': return back;
    case 'crosshatch': return hatch + back;
    case 'horizontal': return lines((i) => `M0 ${1.5 + i * 3}H22`, 5);
    case 'vertical': return lines((i) => `M${1.5 + i * 3} 0V14`, 8);
    case 'dots': return dots((i) => [2 + (i % 6) * 3.6, 2 + Math.floor(i / 6) * 3.4], 24);
    case 'dots-offset': return dots((i) => [2 + (i % 6) * 3.6 + (Math.floor(i / 6) % 2) * 1.8, 2 + Math.floor(i / 6) * 3.4], 24);
    case 'stipple': return dots((i) => [((i * 7) % 20) + 1.5, ((i * 5) % 12) + 1.2], 26);
    default: return '';
  }
}

function areaSwatch(a: AreaStyle) {
  return svgUrl(`<rect width="22" height="14" fill="${a.fill}" opacity="${a.fillOpacity}"/>${patternSample(a.pattern, a.patternColor, Math.max(0.35, a.patternOpacity))}`);
}

const DASH_ARRAY: Record<string, string> = { solid: '', dashed: '3 2', dotted: '.1 2', 'dash-dot': '4 1.6 .1 1.6' };

function lineSwatch(l: LineStyle & { double?: boolean; ties?: boolean }, paper: string) {
  const w = Math.min(3.5, Math.max(1, l.width * 1.5));
  const dash = DASH_ARRAY[l.dash] ? ` stroke-dasharray="${DASH_ARRAY[l.dash]}" stroke-linecap="round"` : '';
  let g = `<path d="M0 7H22" stroke="${l.color}" stroke-width="${w}"${dash}/>`;
  if (l.double) g = `<path d="M0 7H22" stroke="${l.color}" stroke-width="${w + 2.6}"/><path d="M0 7H22" stroke="${paper}" stroke-width="${w + 0.8}"/>`;
  if (l.ties) g += Array.from({ length: 5 }, (_, i) => `<path d="M${2 + i * 4.5} 4.6v4.8" stroke="${l.color}" stroke-width=".8"/>`).join('');
  return svgUrl(`<g opacity="${l.opacity}">${g}</g>`);
}

export class Panel {
  private refreshers: (() => void)[] = [];
  private sectionPaths: Path[] = [];
  private layerShows: { path: Path; row: HTMLElement }[] = []; // this section's layer checkboxes, for its All row

  constructor(
    private root: HTMLElement,
    private settings: () => Settings,
    private onChange: (path: Path, kind: ChangeKind) => void,
    private defaults: () => Settings,
    private look: () => Settings = settings, // the settings as drawn, for swatch colours
  ) {}

  build(sections: Section[]) {
    this.root.innerHTML = '';
    this.refreshers = [];
    let group = '';
    sections.forEach((sec, n) => {
      if (sec.group !== group) this.root.append(el('h2', { class: 'panel-group' }, (group = sec.group)));
      this.sectionPaths = [];
      this.layerShows = [];
      const body = el('div', { class: 'sec-body' }, ...sec.controls.map((c) => this.control(c)));
      const shows = this.layerShows.filter((l) => l.row.parentElement === body);
      if (shows.length > 1) body.insertBefore(this.allRow(sec.title, shows.map((l) => l.path)), shows[0].row);
      const paths = this.sectionPaths;
      if (paths.length) {
        const reset = el('button', { type: 'button', class: 'link section-reset' }, 'Reset section') as HTMLButtonElement;
        reset.onclick = () => this.reset(paths);
        // Yellow, like a changed setting's reset, while anything in the section differs from its default.
        const sync = () => {
          const changed = paths.some((p) => !same(getPath(this.settings(), p), getPath(this.defaults(), p)));
          reset.disabled = !changed;
          reset.classList.toggle('changed', changed);
        };
        this.refreshers.push(sync);
        sync();
        body.append(reset);
      }
      const fold = foldable(body, `sec-${n}`);
      const head = el(
        'button',
        { type: 'button', class: 'sec-head', 'aria-controls': fold.el.id },
        el('span', { class: 'sec-title' }, sec.title),
        el('span', { class: 'sec-icon' }, icon(sec.icon)),
        el('span', { class: 'sec-chev' }, icon(ICONS.right)),
      );
      const box = el('section', { class: 'sec' }, head, fold.el);
      const setOpen = (open: boolean) => {
        fold.set(open);
        head.setAttribute('aria-expanded', String(open));
        box.classList.toggle('open', open);
      };
      head.onclick = () => setOpen(!fold.isOpen());
      setOpen(!!sec.open);
      this.root.append(box);
    });
  }

  /** Restore paths to their defaults, firing one change per affected kind. */
  reset(paths: Path[]) {
    // A focused number box skips syncing (so typing isn't overwritten); release it.
    (document.activeElement as HTMLElement | null)?.blur?.();
    const kinds = new Map<ChangeKind, Path>();
    const defaults = this.defaults();
    for (const p of paths) {
      setPath(this.settings(), p, structuredClone(getPath(defaults, p)));
      kinds.set(kindFor(p), p);
    }
    this.refresh();
    for (const [kind, p] of kinds) this.onChange(p, kind);
  }

  // Resets one setting (or a few shown as one row); disabled while they're already the default.
  private resetBtn(path: Path | Path[], label: string) {
    const paths = Array.isArray(path) ? path : [path];
    this.sectionPaths.push(...paths);
    const b = el('button', { type: 'button', class: 'reset', title: 'Reset to default', 'aria-label': `Reset ${label} to default` }, icon(ICONS.reset)) as HTMLButtonElement;
    b.onclick = () => this.reset(paths);
    const sync = () => {
      const changed = paths.some((p) => !same(getPath(this.settings(), p), getPath(this.defaults(), p)));
      b.disabled = !changed;
      b.classList.toggle('changed', changed);
    };
    this.refreshers.push(sync);
    sync();
    return b;
  }

  /** A checkbox over a section's layers, labelled Select all (with a plus), or Deselect all once all show (with a dash). */
  private allRow(title: string, paths: Path[]) {
    const input = el('input', { type: 'checkbox', class: 'check' }) as HTMLInputElement;
    const text = el('span', { class: 'all-label' });
    const count = el('span', { class: 'all-count' });
    const shown = () => paths.filter((p) => !!getPath(this.settings(), p)).length;
    const sync = () => {
      const n = shown();
      input.checked = n === paths.length;
      input.indeterminate = n > 0 && n < paths.length;
      const action = input.checked ? 'Deselect all' : 'Select all';
      text.textContent = action;
      input.setAttribute('aria-label', `${action} ${title.toLowerCase()}`);
      count.textContent = `${n} of ${paths.length} shown`;
    };
    input.onchange = () => {
      const show = shown() < paths.length;
      const kinds = new Map<ChangeKind, Path>();
      for (const p of paths) {
        setPath(this.settings(), p, show);
        kinds.set(kindFor(p), p);
      }
      this.refresh();
      for (const [kind, p] of kinds) this.onChange(p, kind);
    };
    this.refreshers.push(sync);
    sync();
    const box = el('span', { class: 'all-box' }, input, el('span', { class: 'all-icon', 'aria-hidden': 'true' }));
    return el('label', { class: 'all-row' }, box, text, count);
  }

  /** Re-read every control from settings (after loading a preset, etc). */
  refresh() {
    for (const r of this.refreshers) r();
  }

  private set(path: Path, v: unknown) {
    setPath(this.settings(), path, v);
    this.onChange(path, kindFor(path));
    this.refresh();
  }

  private number(path: Path, label: string, step: number | undefined, places: number | undefined, unit: Text | undefined, valid?: (v: number) => boolean, limits: { min?: number; max?: number } = {}) {
    const { box, sync } = numberBox({ label, step, places, unit, ...limits, read: () => getPath(this.settings(), path), write: (v) => this.set(path, v), valid });
    this.refreshers.push(sync);
    return row(label, this.resetBtn(path, label), box);
  }

  // Typed values may go beyond a range's suggested min and max on purpose; only the arrows stop there.
  private range(path: Path, label: string, step: number, unit?: Text, min?: number, max?: number) {
    return this.number(path, label, step, decimals(step), unit, undefined, { min, max });
  }

  /** A bare checkbox bound to a boolean. */
  private check(path: Path, label: string) {
    const input = el('input', { type: 'checkbox', class: 'check', 'aria-label': label }) as HTMLInputElement;
    const sync = () => (input.checked = !!getPath(this.settings(), path));
    input.onchange = () => this.set(path, input.checked);
    this.refreshers.push(sync);
    sync();
    return input;
  }

  private toggle(path: Path, label: string, hint?: Hint) {
    const box = el('span', { class: 'ctl-check' }, this.check(path, label));
    if (hint) box.prepend(this.hint(hint));
    return row(label, this.resetBtn(path, label), box);
  }

  // The faded info icon Force show uses, turning yellow while the hint has advice; clicking it then follows it.
  private hint(h: Hint) {
    const info = el('button', { type: 'button', class: 'force-info' }, icon(ICONS.info)) as HTMLButtonElement;
    info.onclick = () => h.hot() && h.act();
    const sync = () => {
      const text = textOf(h.text);
      info.classList.toggle('off', h.hot());
      info.title = text;
      info.setAttribute('aria-label', text);
    };
    this.refreshers.push(sync);
    sync();
    return info;
  }

  private note(text: Text) {
    const n = el('p', { class: 'note' });
    const sync = () => (n.textContent = textOf(text));
    this.refreshers.push(sync);
    sync();
    return n;
  }

  // A layer: visibility checkbox, then a box whose head (swatch, name) opens the layer's own settings inside it.
  private layer(label: string, showPath: Path | null, body: HTMLElement[], swatch?: () => string, opts: { cls?: string; tag?: string } = {}) {
    const sw = el('span', { class: 'swatch', 'aria-hidden': 'true' });
    const fold = foldable(el('div', { class: 'layer-body' }, ...body));
    const head = el(
      'button',
      { type: 'button', class: 'layer-head', 'aria-expanded': 'false', 'aria-label': `${label} settings` },
      ...(swatch ? [sw] : []),
      el('span', { class: 'layer-name' }, label),
      ...(opts.tag ? [el('span', { class: 'layer-tag' }, opts.tag)] : []),
      el('span', { class: 'chev' }, icon(ICONS.right)),
    ) as HTMLButtonElement;
    if (showPath) this.sectionPaths.push(showPath);
    const wrap: HTMLElement = el('div', { class: (showPath ? 'layer' : 'layer plain') + (opts.cls ? ` ${opts.cls}` : '') }, ...(showPath ? [this.check(showPath, `Show ${label}`)] : []), el('div', { class: 'layer-box' }, head, fold.el));
    if (showPath) this.layerShows.push({ path: showPath, row: wrap });
    head.onclick = () => {
      const open = !fold.isOpen();
      fold.set(open);
      head.setAttribute('aria-expanded', String(open));
      wrap.classList.toggle('open', open);
    };
    const sync = () => {
      if (showPath) wrap.classList.toggle('off', !getPath(this.settings(), showPath));
      if (swatch) {
        // The paper is the swatch's own colour, so the scaled SVG's edges blend into it rather than the panel.
        sw.style.backgroundColor = this.look().palette.paper;
        sw.style.backgroundImage = swatch();
      }
    };
    this.refreshers.push(sync);
    sync();
    return wrap;
  }

  // Force show, with a faded info icon left of the box whose tooltip gives the limits. If it turned
  // itself off the icon turns yellow, says why, and clicking it goes back to the zoom it works at.
  private force(p: Path, f: ForceInfo) {
    const label = 'Force show';
    const info = el('button', { type: 'button', class: 'force-info' }, icon(ICONS.info)) as HTMLButtonElement;
    info.onclick = () => f.off() && f.restore();
    const sync = () => {
      const off = f.off();
      const text = off ?? textOf(f.note);
      info.classList.toggle('off', !!off);
      info.title = text;
      info.setAttribute('aria-label', text);
    };
    this.refreshers.push(sync);
    sync();
    return [row(label, this.resetBtn(`${p}.force`, label), el('span', { class: 'ctl-check' }, info, this.check(`${p}.force`, label)))];
  }

  /** A number a label class follows from the Default (shown greyed) until it is set here. */
  private inheritNumber(path: Path, label: string, step: number, unit: string, fallback: () => number, min?: number, max?: number) {
    const { box, sync } = numberBox({ label, step, places: decimals(step), unit, min, max, read: () => getPath(this.settings(), path) ?? fallback(), write: (v) => this.set(path, v) });
    const syncAll = () => {
      sync();
      box.classList.toggle('inherit', getPath(this.settings(), path) === null);
    };
    this.refreshers.push(syncAll);
    syncAll();
    return row(label, this.resetBtn(path, label), box);
  }

  /** A colour a label class follows from the Default (shown greyed) until it is set here. */
  private inheritColor(path: Path, label: string, fallback: () => string) {
    const input = el('input', { type: 'color', 'aria-label': label }) as HTMLInputElement;
    const chip = el('span', { class: 'chip' });
    const hex = el('span', { class: 'hex' });
    const box = el('label', { class: 'box color' }, hex, chip, input);
    const sync = () => {
      const own: string | null = getPath(this.settings(), path);
      const v = own ?? fallback();
      input.value = v;
      chip.style.background = v;
      hex.textContent = v.toUpperCase();
      box.classList.toggle('inherit', own === null);
    };
    input.oninput = () => this.set(path, input.value);
    this.refreshers.push(sync);
    sync();
    return row(label, this.resetBtn(path, label), box);
  }

  // ---- lettering: a label class follows the Labels Default (labels.style) and a line of poster text the Text Default (poster.style)
  // where its own value is null; anything else stands alone ----

  private defaultOf = (p: Path): Path | null =>
    p.startsWith('labels.') && p !== 'labels.style' ? 'labels.style' : /^poster.(title|subtitle|credits|date)$/.test(p) ? 'poster.style' : null;
  private isDefault = (p: Path) => this.defaultOf(p) === null;
  private defaultsOf = (p: Path) => getPath(this.settings(), this.defaultOf(p) ?? p);

  private fontRow(p: Path, fonts: () => string[]) {
    const own = !this.isDefault(p);
    const input = el('select', { 'aria-label': 'Font' }) as HTMLSelectElement;
    const box = selectBox(input);
    const sync = () => {
      const v: string | null = getPath(this.settings(), `${p}.font`);
      const list = fonts();
      const opts: [string, string][] = [...(own ? [['', 'Default'] as [string, string]] : []), ...(v && !list.includes(v) ? [v] : []).concat(list).map((f): [string, string] => [f, f])];
      if (input.options.length !== opts.length || [...input.options].some((o, i) => o.value !== opts[i][0])) input.replaceChildren(...opts.map(([o, l]) => el('option', { value: o }, l)));
      input.value = v ?? '';
      box.classList.toggle('inherit', own && v === null);
    };
    input.onchange = () => this.set(`${p}.font`, input.value || null);
    this.refreshers.push(sync);
    sync();
    return row('Font', this.resetBtn(`${p}.font`, 'Font'), box);
  }

  /** Bold, Italic, Underline: each shows the value in effect; a class's own value is dropped once it matches the Default. */
  private styleRow(p: Path) {
    const keys = [
      ['bold', 'Bold', 'B'],
      ['italic', 'Italic', 'I'],
      ['underline', 'Underline', 'U'],
    ] as const;
    const buttons = keys.map(([k, title, glyph]) => {
      const b = el('button', { type: 'button', class: `type-tool t-${k}`, title, 'aria-label': title }, glyph) as HTMLButtonElement;
      const on = () => (this.isDefault(p) ? getPath(this.settings(), `${p}.${k}`) : (getPath(this.settings(), `${p}.${k}`) ?? this.defaultsOf(p)[k])) as boolean;
      b.onclick = () => {
        const next = !on();
        this.set(`${p}.${k}`, this.isDefault(p) || next !== this.defaultsOf(p)[k] ? next : null);
      };
      const sync = () => {
        b.classList.toggle('on', on());
        b.setAttribute('aria-pressed', String(on()));
      };
      this.refreshers.push(sync);
      sync();
      return b;
    });
    return row('Style', this.resetBtn(keys.map(([k]) => `${p}.${k}`), 'Style'), el('span', { class: 'type-tools', role: 'group', 'aria-label': 'Style' }, ...buttons));
  }

  /** Uppercase, Lowercase, Title case, Small caps: one of four, like a radio group. */
  private caseRow(p: Path) {
    const cases: [LabelCase, string, HTMLElement | string][] = [
      ['upper', 'Uppercase', 'AB'],
      ['lower', 'Lowercase', 'ab'],
      ['title', 'Title case (as written)', 'Ab'],
      ['small', 'Small caps (capitals, first letter larger)', el('span', { class: 'small-caps' }, 'AB')],
    ];
    const current = () => (getPath(this.settings(), `${p}.case`) ?? (this.isDefault(p) ? null : this.defaultsOf(p).case)) as LabelCase;
    const buttons = cases.map(([k, title, glyph]) => {
      const b = el('button', { type: 'button', class: 'type-tool', role: 'radio', title, 'aria-label': title }, glyph) as HTMLButtonElement;
      b.onclick = () => this.set(`${p}.case`, this.isDefault(p) || k !== this.defaultsOf(p).case ? k : null);
      const sync = () => {
        b.classList.toggle('on', current() === k);
        b.setAttribute('aria-checked', String(current() === k));
      };
      this.refreshers.push(sync);
      sync();
      return b;
    });
    return row('Case', this.resetBtn(`${p}.case`, 'Case'), el('span', { class: 'type-tools cases', role: 'radiogroup', 'aria-label': 'Case' }, ...buttons));
  }

  private control(c: Control): HTMLElement {
    switch (c.type) {
      case 'color': {
        const input = el('input', { type: 'color', 'aria-label': c.label }) as HTMLInputElement;
        // Laid out like a number box: the hex right-aligned, and the swatch where the unit would be.
        const chip = el('span', { class: 'chip' });
        const hex = el('span', { class: 'hex' });
        const sync = () => {
          const v = getPath(this.settings(), c.path);
          input.value = v;
          chip.style.background = v;
          hex.textContent = String(v).toUpperCase();
        };
        input.oninput = () => this.set(c.path, input.value);
        this.refreshers.push(sync);
        sync();
        return row(c.label, this.resetBtn(c.path, c.label), el('label', { class: 'box color' }, hex, chip, input));
      }
      case 'range':
        return this.range(c.path, c.label, c.step, c.unit, c.min, c.max);
      case 'number':
        // With an explicit min (e.g. 0 for margins) that's the floor; otherwise values must be positive.
        return this.number(c.path, c.label, c.step, undefined, c.unit, (v) => (c.min !== undefined ? v >= c.min : v > 0) && (c.max === undefined || v <= c.max));
      case 'toggle':
        return this.toggle(c.path, c.label, c.hint);
      case 'select': {
        const input = el('select', { 'aria-label': c.label }) as HTMLSelectElement;
        const sync = () => {
          const opts = normOptions(typeof c.options === 'function' ? c.options() : c.options);
          const v = String(getPath(this.settings(), c.path));
          // Keep a saved value selectable even if it's not in the list (e.g. a font that was removed).
          const all = opts.some(([o]) => o === v) ? opts : [[v, optionLabel(v)] as [string, string], ...opts];
          if (input.options.length !== all.length || [...input.options].some((o, i) => o.value !== all[i][0])) {
            input.replaceChildren(...all.map(([o, l]) => el('option', { value: o }, l)));
          }
          input.value = v;
        };
        input.onchange = () => {
          const cur = getPath(this.settings(), c.path);
          this.set(c.path, typeof cur === 'number' ? +input.value : input.value);
        };
        this.refreshers.push(sync);
        sync();
        return row(c.label, this.resetBtn(c.path, c.label), selectBox(input));
      }
      case 'line': {
        const p = c.path;
        return this.layer(
          c.label,
          `${p}.show`,
          [
            this.control({ type: 'color', path: `${p}.color`, label: 'Colour' }),
            this.range(`${p}.width`, 'Width', 0.05, undefined, 0),
            this.range(`${p}.opacity`, 'Opacity', 0.01, undefined, 0, 1),
            this.control({ type: 'select', path: `${p}.dash`, label: 'Line style', options: DASHES }),
            this.range(`${p}.minzoom`, 'Min zoom', 0.5, undefined, 0, 22),
            this.range(`${p}.minWidth`, 'Min width', 0.05, 'px', 0),
            ...(c.force ? this.force(p, c.force) : []),
            ...(c.extras ?? []).map((x) => this.control(x)),
          ],
          () => lineSwatch(getPath(this.look(), p), this.look().palette.paper),
        );
      }
      case 'area': {
        const p = c.path;
        return this.layer(
          c.label,
          `${p}.show`,
          [
            this.control({ type: 'heading', text: 'Fill' }),
            this.control({ type: 'color', path: `${p}.fill`, label: 'Colour' }),
            this.range(`${p}.fillOpacity`, 'Opacity', 0.01, undefined, 0, 1),
            this.control({ type: 'heading', text: 'Engraved pattern' }),
            this.control({ type: 'select', path: `${p}.pattern`, label: 'Pattern', options: PATTERNS }),
            this.control({ type: 'color', path: `${p}.patternColor`, label: 'Colour' }),
            this.range(`${p}.patternOpacity`, 'Opacity', 0.01, undefined, 0, 1),
            this.range(`${p}.patternSpacing`, 'Spacing', 0.5, 'px', 0),
            this.range(`${p}.patternWidth`, 'Line width', 0.05, 'px', 0),
            this.control({ type: 'heading', text: 'Border' }),
            this.toggle(`${p}.outline`, 'Show border'),
            this.control({ type: 'color', path: `${p}.outlineColor`, label: 'Colour' }),
            this.range(`${p}.outlineWidth`, 'Width', 0.05, 'px', 0),
            this.range(`${p}.outlineOpacity`, 'Opacity', 0.01, undefined, 0, 1),
            this.control({ type: 'select', path: `${p}.outlineDash`, label: 'Line style', options: DASHES }),
            this.control({ type: 'heading', text: 'Visibility' }),
            this.range(`${p}.minzoom`, 'Min zoom', 0.5, undefined, 0, 22),
            ...(c.extras ?? []).map((x) => this.control(x)),
            ...(c.note ? [this.note(c.note)] : []),
          ],
          () => areaSwatch(getPath(this.look(), p)),
        );
      }
      case 'text': {
        const input = el('input', { type: 'text', 'aria-label': c.label }) as HTMLInputElement;
        const sync = () => {
          if (document.activeElement !== input) input.value = getPath(this.settings(), c.path) ?? '';
          input.placeholder = textOf(c.placeholder);
        };
        input.oninput = () => this.set(c.path, input.value);
        input.onblur = sync;
        this.refreshers.push(sync);
        sync();
        return row(c.label, this.resetBtn(c.path, c.label), el('label', { class: 'box text' }, input));
      }
      case 'labelClass': {
        const p = c.path;
        const key = p.split('.').pop() as LabelKey;
        const d = () => this.settings().labels.style;
        const curved = key !== 'poi' && key !== 'street'; // streets follow their road; POI text sits beside its dot
        return this.layer(c.label, `${p}.show`, [
          this.fontRow(p, c.fonts),
          this.styleRow(p),
          this.inheritNumber(`${p}.size`, 'Size', 0.5, 'px', () => defaultSize(this.settings(), key), 0),
          this.inheritNumber(`${p}.letterSpacing`, 'Letter spacing', 0.01, 'em', () => defaultSpacing(this.settings(), key)),
          this.caseRow(p),
          ...(curved ? [this.inheritNumber(`${p}.curve`, 'Curve', 0.01, '', () => d().curve)] : []),
          this.range(`${p}.minzoom`, 'Min zoom', 0.5, undefined, 0, 22),
          ...(c.force ? this.force(p, c.force) : []),
          this.control({ type: 'heading', text: 'Halo' }),
          this.inheritColor(`${p}.haloColor`, 'Colour', () => this.settings().palette.halo),
          this.inheritNumber(`${p}.haloWidth`, 'Distance', 0.1, 'px', () => d().haloWidth, 0),
          this.inheritNumber(`${p}.haloBlur`, 'Blur radius', 0.1, 'px', () => d().haloBlur, 0),
          this.inheritNumber(`${p}.haloOpacity`, 'Opacity', 0.01, '', () => d().haloOpacity, 0, 1),
        ]);
      }
      case 'labelDefault': {
        const p = c.path;
        return this.layer(
          'Default',
          null,
          [
            this.fontRow(p, c.fonts),
            this.styleRow(p),
            this.range(`${p}.size`, 'Size', 0.5, 'px', 0),
            this.range(`${p}.letterSpacing`, 'Letter spacing', 0.01, 'em'),
            this.caseRow(p),
            this.range(`${p}.curve`, 'Curve', 0.01),
            this.control({ type: 'heading', text: 'Halo' }),
            this.control({ type: 'color', path: 'palette.halo', label: 'Colour' }),
            this.range(`${p}.haloWidth`, 'Distance', 0.1, 'px', 0),
            this.range(`${p}.haloBlur`, 'Blur radius', 0.1, 'px', 0),
            this.range(`${p}.haloOpacity`, 'Opacity', 0.01, undefined, 0, 1),
          ],
          undefined,
          { cls: 'lettering-default' },
        );
      }
      case 'heading':
        return el('h3', { class: 'sub' }, c.text);
      case 'note':
        return this.note(c.text);
      case 'group':
        return this.layer(c.label, c.show ?? null, c.controls.map((x) => this.control(x)), undefined, { cls: c.cls });
      case 'inherit':
        return this.inheritNumber(c.path, c.label, c.step, c.unit ?? '', c.fallback, c.min, c.max);
      case 'font':
        return this.fontRow(c.path, c.fonts);
      case 'textStyle':
        return this.styleRow(c.path);
      case 'textCase':
        return this.caseRow(c.path);
      case 'custom':
        return c.render();
      case 'when': {
        const wrap = el('div', { class: 'when' }, ...c.controls.map((x) => this.control(x)));
        const sync = () => {
          const on = c.test();
          if (c.mute) {
            wrap.classList.toggle('muted-rows', !on);
            wrap.inert = !on;
          } else wrap.hidden = !on;
        };
        this.refreshers.push(sync);
        sync();
        return wrap;
      }
    }
  }
}
