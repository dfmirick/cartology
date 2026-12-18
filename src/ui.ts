import { DASHES, PATTERNS, type AreaStyle, type BoxShape, type LabelCase, type LineStyle, type Settings } from './settings';
import { ICONS, icon } from './icons';
import { defaultSize, defaultSpacing, type LabelKey } from './labels/style';

export type ChangeKind = 'style' | 'water' | 'mask' | 'grain' | 'frame' | 'palette' | 'mode' | 'quality' | 'target' | 'none';

type Path = string;
type Text = string | (() => string);
type Choice = [value: string, label: string];
type Option = string | Choice;

export type Control =
  | { type: 'color'; path: Path; label: string }
  | { type: 'range'; path: Path; label: string; min: number; max: number; step: number; unit?: Text }
  | { type: 'number'; path: Path; label: string; min?: number; max?: number; step?: number; unit?: Text }
  | { type: 'toggle'; path: Path; label: string; hint?: Hint }
  | { type: 'select'; path: Path; label: string; options: Option[] | (() => Option[]) }
  | { type: 'line'; path: Path; label: string; extras?: Control[]; force?: ForceInfo }
  | { type: 'area'; path: Path; label: string; note?: Text; extras?: Control[]; force?: ForceInfo }
  | { type: 'text'; path: Path; label: string; placeholder?: Text }
  | { type: 'labelClass'; path: Path; label: string; fonts: () => string[]; force?: ForceInfo; extras?: Control[] }
  | { type: 'labelDefault'; path: Path; fonts: () => string[] }
  | { type: 'heading'; text: string }
  | { type: 'note'; text: Text }
  | { type: 'group'; label: string; controls: Control[]; show?: Path; cls?: string }
  | { type: 'inherit'; path: Path; label: string; step: number; unit?: string; min?: number; max?: number; fallback: () => number }
  | { type: 'font'; path: Path; fonts: () => string[] }
  | { type: 'textStyle'; path: Path }
  | { type: 'textCase'; path: Path }
  | { type: 'textBox'; path: Path; unit: string }
  | { type: 'custom'; render: () => HTMLElement }
  | { type: 'when'; test: () => boolean; controls: Control[]; mute?: boolean };

type ControlOf<T extends Control['type']> = Extract<Control, { type: T }>;

export interface Hint {
  text: Text;
  hot: () => boolean;
  act: () => void;
}

export interface ForceInfo {
  note: Text;
  off: () => string | null;
  restore: () => void;
  present: () => number | null;
}

export interface Section {
  group: string;
  title: string;
  icon: string;
  open?: boolean;
  controls: Control[];
}

interface NumberBoxOptions {
  label: string;
  step?: number;
  places?: number;
  unit?: Text;
  min?: number;
  max?: number;
  read: () => number;
  write: (v: number) => void;
  valid?: (v: number) => boolean;
}

interface NumberRange {
  step: number;
  unit?: Text;
  min?: number;
  max?: number;
}

const OPACITY: NumberRange = { step: 0.01, min: 0, max: 1 };
const MIN_ZOOM: NumberRange = { step: 0.5, min: 0, max: 22 };
const PX_WIDTH: NumberRange = { step: 0.05, unit: 'px', min: 0 };

const MIN_ARROW_STEP = 0.05;
const SHIFT_STEPS = 10;
const REPEAT_DELAY = 400;
const REPEAT_INTERVAL = 90;
const FAST_REPEAT_INTERVAL = 40;
const FAST_REPEAT_AFTER = 900;


const DASH_ARRAY: Record<string, string> = { solid: '', dashed: '3 2', dotted: '.1 2', 'dash-dot': '4 1.6 .1 1.6' };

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
  if (path.startsWith('target.')) return 'frame';
  if (path.startsWith('palette.') || path.startsWith('adjust.')) return 'palette';
  if (path.startsWith('water.')) return 'water';
  if (path.startsWith('layers.') || path.startsWith('labels.')) return 'style';
  if (path.startsWith('paper.')) return 'grain';
  if (path.startsWith('export.') || path.startsWith('poster.')) return 'frame';
  return 'none';
}

const letteringDefaultFor = (path: Path): Path | null => (path.startsWith('labels.') && path !== 'labels.style' ? 'labels.style' : /^poster.(title|subtitle|credits|date)$/.test(path) ? 'poster.style' : null);

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, any> = {}, ...children: (Node | string)[]) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (name === 'class') element.className = value;
    else if (value !== undefined) element.setAttribute(name, String(value));
  }
  element.append(...children);
  return element;
}

const textOf = (text: Text | undefined) => (typeof text === 'function' ? text() : (text ?? ''));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const releaseFocus = () => (document.activeElement as HTMLElement | null)?.blur?.();

const decimals = (step: number) => (step >= 1 ? 0 : Math.min(3, Math.max(0, -Math.floor(Math.log10(step)))));
const formatNumber = (v: number, places?: number) => (places === undefined ? String(+v.toFixed(4)) : v.toFixed(places));
const arrowStep = (step = 1) => (step >= 0.01 && step < MIN_ARROW_STEP ? MIN_ARROW_STEP : step);

const optionLabel = (value: string) => (value ? value[0].toUpperCase() + value.slice(1).replace(/-/g, ' ') : value);
const choicesOf = (options: Option[]): Choice[] => options.map((o) => (Array.isArray(o) ? o : [o, optionLabel(o)]));

function setChoices(select: HTMLSelectElement, choices: Choice[]) {
  if (select.options.length === choices.length && [...select.options].every((o, i) => o.value === choices[i][0])) return;
  select.replaceChildren(...choices.map(([value, label]) => el('option', { value }, label)));
}

export function row(label: string, reset: HTMLElement | null, control: HTMLElement) {
  return el('div', { class: 'row' }, el('span', { class: 'row-label' }, label), reset ?? el('span'), control);
}

export function selectBox(select: HTMLSelectElement) {
  return el('span', { class: 'box select' }, select, icon(ICONS.menuDown));
}

const heading = (text: string) => el('h3', { class: 'sub' }, text);

function foldable(content: HTMLElement, id?: string) {
  const fold = el('div', { class: 'fold', id }, el('div', { class: 'fold-inner' }, content));
  const controlledBy = (head: HTMLElement, box: HTMLElement, initiallyOpen: boolean) => {
    const setOpen = (open: boolean) => {
      fold.classList.toggle('open', open);
      fold.inert = !open;
      head.setAttribute('aria-expanded', String(open));
      box.classList.toggle('open', open);
    };
    head.onclick = () => setOpen(!fold.classList.contains('open'));
    setOpen(initiallyOpen);
  };
  return { fold, controlledBy };
}

export function numberBox(opts: NumberBoxOptions) {
  const input = el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', 'aria-label': opts.label });
  const unit = el('span', { class: 'unit', 'aria-hidden': 'true' });
  const step = arrowStep(opts.step);
  const ok = (v: number) => Number.isFinite(v) && !(v < (opts.min ?? -Infinity) || v > (opts.max ?? Infinity)) && (opts.valid?.(v) ?? true);
  const current = () => {
    const typed = parseFloat(input.value);
    return Number.isFinite(typed) ? typed : opts.read();
  };
  const next = (from: number, dir: 1 | -1, times = 1) => {
    const bound = dir > 0 ? opts.max : opts.min;
    if (bound !== undefined && (dir > 0 ? from >= bound : from <= bound)) return null;
    let v = +(from + dir * step * times).toFixed(6);
    if (bound !== undefined && (dir > 0 ? v > bound : v < bound)) v = bound;
    return ok(v) ? v : null;
  };
  const stepBy = (dir: 1 | -1, shift: boolean) => {
    const v = next(current(), dir, shift ? SHIFT_STEPS : 1);
    if (v === null) return false;
    input.value = formatNumber(v, opts.places);
    opts.write(v);
    return true;
  };
  const arrow = (dir: 1 | -1) => {
    const up = dir > 0;
    const button = el('button', { type: 'button', class: 'step', tabindex: '-1', title: up ? 'Up one step' : 'Down one step', 'aria-label': `${up ? 'Increase' : 'Decrease'} ${opts.label}` });
    button.append(icon(up ? ICONS.up : ICONS.down, 12));
    let timer = 0;
    const stop = () => clearTimeout(timer);
    button.onpointerdown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      try {
        button.setPointerCapture(e.pointerId);
      } catch {}
      if (!stepBy(dir, e.shiftKey)) return;
      const started = performance.now();
      const repeat = () => {
        if (!stepBy(dir, e.shiftKey)) return;
        timer = window.setTimeout(repeat, performance.now() - started > FAST_REPEAT_AFTER ? FAST_REPEAT_INTERVAL : REPEAT_INTERVAL);
      };
      timer = window.setTimeout(repeat, REPEAT_DELAY);
    };
    button.onpointerup = button.onpointercancel = button.onlostpointercapture = button.onpointerleave = stop;
    button.onclick = (e) => e.preventDefault();
    return button;
  };
  const up = arrow(1);
  const down = arrow(-1);
  const sync = () => {
    if (document.activeElement !== input) input.value = formatNumber(opts.read(), opts.places);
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

const svgUrl = (body: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="22" height="14" viewBox="0 0 22 14">${body}</svg>`)}")`;
const times = (n: number, part: (i: number) => string) => Array.from({ length: n }, (_, i) => part(i)).join('');

function patternSample(pattern: string, color: string, opacity: number) {
  const line = (d: string) => `<path d="${d}" stroke="${color}" stroke-width=".6" opacity="${opacity}"/>`;
  const dot = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r=".6" fill="${color}" opacity="${opacity}"/>`;
  const hatch = times(12, (i) => line(`M${-12 + i * 3} 14L${2 + i * 3} 0`));
  const back = times(12, (i) => line(`M${-12 + i * 3} 0L${2 + i * 3} 14`));
  switch (pattern) {
    case 'hatch': return hatch;
    case 'hatch-back': return back;
    case 'crosshatch': return hatch + back;
    case 'horizontal': return times(5, (i) => line(`M0 ${1.5 + i * 3}H22`));
    case 'vertical': return times(8, (i) => line(`M${1.5 + i * 3} 0V14`));
    case 'dots': return times(24, (i) => dot(2 + (i % 6) * 3.6, 2 + Math.floor(i / 6) * 3.4));
    case 'dots-offset': return times(24, (i) => dot(2 + (i % 6) * 3.6 + (Math.floor(i / 6) % 2) * 1.8, 2 + Math.floor(i / 6) * 3.4));
    case 'stipple': return times(26, (i) => dot(((i * 7) % 20) + 1.5, ((i * 5) % 12) + 1.2));
    default: return '';
  }
}

function areaSwatch(area: AreaStyle) {
  return svgUrl(`<rect width="22" height="14" fill="${area.fill}" opacity="${area.fillOpacity}"/>${patternSample(area.pattern, area.patternColor, Math.max(0.35, area.patternOpacity))}`);
}

function lineSwatch(line: LineStyle & { double?: boolean; ties?: boolean }, paper: string) {
  const width = Math.min(3.5, Math.max(1, line.width * 1.5));
  const dash = DASH_ARRAY[line.dash] ? ` stroke-dasharray="${DASH_ARRAY[line.dash]}" stroke-linecap="round"` : '';
  const rule = line.double
    ? `<path d="M0 7H22" stroke="${line.color}" stroke-width="${width + 2.6}"/><path d="M0 7H22" stroke="${paper}" stroke-width="${width + 0.8}"/>`
    : `<path d="M0 7H22" stroke="${line.color}" stroke-width="${width}"${dash}/>`;
  const ties = line.ties ? times(5, (i) => `<path d="M${2 + i * 4.5} 4.6v4.8" stroke="${line.color}" stroke-width=".8"/>`) : '';
  return svgUrl(`<g opacity="${line.opacity}">${rule}${ties}</g>`);
}

export class Panel {
  private refreshers: (() => void)[] = [];
  private sectionPaths: Path[] = [];
  private layerShows: { path: Path; row: HTMLElement }[] = [];

  constructor(
    private root: HTMLElement,
    private settings: () => Settings,
    private onChange: (paths: Path[], kind: ChangeKind) => void,
    private defaults: () => Settings,
    private look: () => Settings = settings,
  ) {}

  build(sections: Section[]) {
    this.root.replaceChildren();
    this.refreshers = [];
    let group = '';
    sections.forEach((section, n) => {
      if (section.group !== group) {
        group = section.group;
        this.root.append(el('h2', { class: 'panel-group' }, group));
      }
      this.root.append(this.section(section, `sec-${n}`));
    });
  }

  refresh() {
    for (const refresher of this.refreshers) refresher();
  }

  private keepInSync(sync: () => void) {
    this.refreshers.push(sync);
    sync();
  }

  private get(path: Path) {
    return getPath(this.settings(), path);
  }

  private set(path: Path, value: unknown) {
    setPath(this.settings(), path, value);
    this.onChange([path], kindFor(path));
    this.refresh();
  }

  private setAll(paths: Path[], valueOf: (path: Path) => unknown) {
    const kinds = new Map<ChangeKind, Path[]>();
    for (const path of paths) {
      setPath(this.settings(), path, valueOf(path));
      const kind = kindFor(path);
      kinds.set(kind, [...(kinds.get(kind) ?? []), path]);
    }
    this.refresh();
    for (const [kind, changed] of kinds) this.onChange(changed, kind);
  }

  private reset(paths: Path[]) {
    releaseFocus();
    const defaults = this.defaults();
    this.setAll(paths, (path) => structuredClone(getPath(defaults, path)));
  }

  private resetsOnClick(button: HTMLButtonElement, paths: Path[]) {
    button.onclick = () => this.reset(paths);
    this.keepInSync(() => {
      const changed = paths.some((path) => !same(this.get(path), getPath(this.defaults(), path)));
      button.disabled = !changed;
      button.classList.toggle('changed', changed);
    });
    return button;
  }

  private resetButton(path: Path | Path[], label: string) {
    const paths = Array.isArray(path) ? path : [path];
    this.sectionPaths.push(...paths);
    return this.resetsOnClick(el('button', { type: 'button', class: 'reset', title: 'Reset to default', 'aria-label': `Reset ${label} to default` }, icon(ICONS.reset)), paths);
  }

  private section(section: Section, id: string) {
    this.sectionPaths = [];
    this.layerShows = [];
    const body = el('div', { class: 'sec-body' }, ...section.controls.map((c) => this.control(c)));
    const shows = this.layerShows.filter((layer) => layer.row.parentElement === body);
    if (shows.length > 1) body.insertBefore(this.allRow(section.title, shows.map((layer) => layer.path)), shows[0].row);
    if (this.sectionPaths.length) body.append(this.resetsOnClick(el('button', { type: 'button', class: 'link section-reset' }, 'Reset section'), this.sectionPaths));
    const { fold, controlledBy } = foldable(body, id);
    const head = el(
      'button',
      { type: 'button', class: 'sec-head', 'aria-controls': id },
      el('span', { class: 'sec-title' }, section.title),
      el('span', { class: 'sec-icon' }, icon(section.icon)),
      el('span', { class: 'sec-chev' }, icon(ICONS.right)),
    );
    const box = el('section', { class: 'sec' }, head, fold);
    controlledBy(head, box, !!section.open);
    return box;
  }

  private allRow(title: string, paths: Path[]) {
    const input = el('input', { type: 'checkbox', class: 'check' });
    const text = el('span', { class: 'all-label' });
    const count = el('span', { class: 'all-count' });
    const shown = () => paths.filter((path) => this.get(path)).length;
    input.onchange = () => {
      const show = shown() < paths.length;
      this.setAll(paths, () => show);
    };
    this.keepInSync(() => {
      const n = shown();
      input.checked = n === paths.length;
      input.indeterminate = n > 0 && n < paths.length;
      const action = input.checked ? 'Deselect all' : 'Select all';
      text.textContent = action;
      input.setAttribute('aria-label', `${action} ${title.toLowerCase()}`);
      count.textContent = `${n} of ${paths.length} shown`;
    });
    return el('label', { class: 'all-row' }, el('span', { class: 'all-box' }, input, el('span', { class: 'all-icon', 'aria-hidden': 'true' }, icon([ICONS.minus, ICONS.plusStem]))), text, count);
  }

  private layer(label: string, body: HTMLElement[], { show, swatch, cls }: { show?: Path; swatch?: () => string; cls?: string } = {}) {
    const sample = el('span', { class: 'swatch', 'aria-hidden': 'true' });
    const { fold, controlledBy } = foldable(el('div', { class: 'layer-body' }, ...body));
    const head = el(
      'button',
      { type: 'button', class: 'layer-head', 'aria-expanded': 'false', 'aria-label': `${label} settings` },
      ...(swatch ? [sample] : []),
      el('span', { class: 'layer-name' }, label),
      el('span', { class: 'chev' }, icon(ICONS.right)),
    );
    if (show) this.sectionPaths.push(show);
    const wrap = el('div', { class: (show ? 'layer' : 'layer plain') + (cls ? ` ${cls}` : '') }, ...(show ? [this.check(show, `Show ${label}`)] : []), el('div', { class: 'layer-box' }, head, fold));
    if (show) this.layerShows.push({ path: show, row: wrap });
    controlledBy(head, wrap, false);
    this.keepInSync(() => {
      if (show) wrap.classList.toggle('off', !this.get(show));
      if (swatch) {
        sample.style.backgroundColor = this.look().palette.paper;
        sample.style.backgroundImage = swatch();
      }
    });
    return wrap;
  }

  private lineLayer({ path, label, force, extras = [] }: ControlOf<'line'>) {
    return this.layer(
      label,
      [
        this.color(`${path}.color`, 'Colour'),
        this.range(`${path}.width`, 'Width', { step: 0.05, min: 0 }),
        this.range(`${path}.opacity`, 'Opacity', OPACITY),
        this.select(`${path}.dash`, 'Line style', DASHES),
        this.range(`${path}.minzoom`, 'Min zoom', MIN_ZOOM),
        this.range(`${path}.minWidth`, 'Min width', PX_WIDTH),
        ...(force ? [this.force(path, force)] : []),
        ...extras.map((c) => this.control(c)),
      ],
      { show: `${path}.show`, swatch: () => lineSwatch(getPath(this.look(), path), this.look().palette.paper) },
    );
  }

  private areaLayer({ path, label, note, force, extras = [] }: ControlOf<'area'>) {
    return this.layer(
      label,
      [
        heading('Fill'),
        this.color(`${path}.fill`, 'Colour'),
        this.range(`${path}.fillOpacity`, 'Opacity', OPACITY),
        heading('Engraved pattern'),
        this.select(`${path}.pattern`, 'Pattern', PATTERNS),
        this.color(`${path}.patternColor`, 'Colour'),
        this.range(`${path}.patternOpacity`, 'Opacity', OPACITY),
        this.range(`${path}.patternSpacing`, 'Spacing', { step: 0.5, unit: 'px', min: 0 }),
        this.range(`${path}.patternWidth`, 'Line width', PX_WIDTH),
        heading('Border'),
        this.toggle(`${path}.outline`, 'Show border'),
        this.color(`${path}.outlineColor`, 'Colour'),
        this.range(`${path}.outlineWidth`, 'Width', PX_WIDTH),
        this.range(`${path}.outlineOpacity`, 'Opacity', OPACITY),
        this.select(`${path}.outlineDash`, 'Line style', DASHES),
        heading('Visibility'),
        this.range(`${path}.minzoom`, 'Min zoom', MIN_ZOOM),
        ...(force ? [this.force(path, force)] : []),
        ...extras.map((c) => this.control(c)),
        ...(note ? [this.note(note)] : []),
      ],
      { show: `${path}.show`, swatch: () => areaSwatch(getPath(this.look(), path)) },
    );
  }

  private check(path: Path, label: string) {
    const input = el('input', { type: 'checkbox', class: 'check', 'aria-label': label });
    input.onchange = () => this.set(path, input.checked);
    this.keepInSync(() => (input.checked = !!this.get(path)));
    return input;
  }

  private toggle(path: Path, label: string, hint?: Hint) {
    const box = el('span', { class: 'ctl-check' }, this.check(path, label));
    if (hint) {
      const act = () => {
        if (hint.hot()) hint.act();
      };
      box.prepend(this.infoButton(act, () => ({ text: textOf(hint.text), hot: hint.hot() })));
    }
    return row(label, this.resetButton(path, label), box);
  }

  private force(path: Path, info: ForceInfo) {
    const label = 'Force show';
    const button = this.infoButton(
      () => {
        if (info.off()) info.restore();
      },
      () => {
        const off = info.off();
        return { hot: !!off, text: off ?? textOf(info.note) };
      },
    );
    const check = this.check(`${path}.force`, label);
    const box = el('span', { class: 'ctl-check' }, button, check);
    this.keepInSync(() => {
      const from = this.get(`${path}.force`) ? null : info.present();
      check.disabled = from !== null;
      box.classList.toggle('present', from !== null);
      check.title = from === null ? '' : from > 0 ? `Already showing at this zoom, from zoom ${from}. Zoom out past that to force them.` : 'Already showing at every zoom. Raise Min zoom to need this.';
    });
    return row(label, this.resetButton(`${path}.force`, label), box);
  }

  private infoButton(act: () => void, state: () => { hot: boolean; text: string }) {
    const button = el('button', { type: 'button', class: 'force-info' }, icon(ICONS.info));
    button.onclick = act;
    this.keepInSync(() => {
      const { hot, text } = state();
      button.classList.toggle('off', hot);
      button.title = text;
      button.setAttribute('aria-label', text);
    });
    return button;
  }

  private number(path: Path, label: string, options: Omit<NumberBoxOptions, 'label' | 'read' | 'write'>) {
    const { box, sync } = numberBox({ label, ...options, read: () => this.get(path), write: (v) => this.set(path, v) });
    this.refreshers.push(sync);
    return row(label, this.resetButton(path, label), box);
  }

  private range(path: Path, label: string, { step, unit, min, max }: NumberRange) {
    return this.number(path, label, { step, places: decimals(step), unit, min, max });
  }

  private color(path: Path, label: string, fallback?: () => string) {
    const input = el('input', { type: 'color', 'aria-label': label });
    const chip = el('span', { class: 'chip' });
    const hex = el('span', { class: 'hex' });
    const box = el('label', { class: 'box color' }, hex, chip, input);
    input.oninput = () => this.set(path, input.value);
    this.keepInSync(() => {
      const own = this.get(path);
      const value = fallback ? (own ?? fallback()) : own;
      input.value = value;
      chip.style.background = value;
      hex.textContent = String(value).toUpperCase();
      if (fallback) box.classList.toggle('inherit', own === null);
    });
    return row(label, this.resetButton(path, label), box);
  }

  private select(path: Path, label: string, options: Option[] | (() => Option[])) {
    const input = el('select', { 'aria-label': label });
    input.onchange = () => {
      const current = this.get(path);
      this.set(path, typeof current === 'number' ? +input.value : input.value);
    };
    this.keepInSync(() => {
      const choices = choicesOf(typeof options === 'function' ? options() : options);
      const value = String(this.get(path));
      setChoices(input, choices.some(([v]) => v === value) ? choices : [[value, optionLabel(value)], ...choices]);
      input.value = value;
    });
    return row(label, this.resetButton(path, label), selectBox(input));
  }

  private text(path: Path, label: string, placeholder?: Text) {
    const input = el('input', { type: 'text', 'aria-label': label });
    const sync = () => {
      if (document.activeElement !== input) input.value = this.get(path) ?? '';
      input.placeholder = textOf(placeholder);
    };
    input.oninput = () => this.set(path, input.value);
    input.onblur = sync;
    this.keepInSync(sync);
    return row(label, this.resetButton(path, label), el('label', { class: 'box text' }, input));
  }

  private note(text: Text) {
    const note = el('p', { class: 'note' });
    this.keepInSync(() => (note.textContent = textOf(text)));
    return note;
  }

  private when({ test, controls, mute }: ControlOf<'when'>) {
    const wrap = el('div', { class: 'when' }, ...controls.map((c) => this.control(c)));
    this.keepInSync(() => {
      const on = test();
      if (mute) {
        wrap.classList.toggle('muted-rows', !on);
        wrap.inert = !on;
      } else wrap.hidden = !on;
    });
    return wrap;
  }

  private labelLayer({ path, label, fonts, force, extras = [] }: ControlOf<'labelClass'>) {
    const key = path.split('.').pop() as LabelKey;
    const lettering = () => this.settings().labels.style;
    const curves = key !== 'poi' && key !== 'street';
    return this.layer(
      label,
      [
        this.fontRow(path, fonts),
        this.styleRow(path),
        this.inheritNumber(`${path}.size`, 'Size', () => defaultSize(this.settings(), key), { step: 0.5, unit: 'px', min: 0 }),
        this.inheritNumber(`${path}.letterSpacing`, 'Letter spacing', () => defaultSpacing(this.settings(), key), { step: 0.01, unit: 'em' }),
        this.caseRow(path),
        ...(curves ? [this.inheritNumber(`${path}.curve`, 'Curve', () => lettering().curve, { step: 0.01 })] : []),
        this.range(`${path}.minzoom`, 'Min zoom', MIN_ZOOM),
        ...(force ? [this.force(path, force)] : []),
        heading('Halo'),
        this.color(`${path}.haloColor`, 'Colour', () => this.settings().palette.halo),
        this.inheritNumber(`${path}.haloWidth`, 'Distance', () => lettering().haloWidth, { step: 0.1, unit: 'px', min: 0 }),
        this.inheritNumber(`${path}.haloBlur`, 'Blur radius', () => lettering().haloBlur, { step: 0.1, unit: 'px', min: 0 }),
        this.inheritNumber(`${path}.haloOpacity`, 'Opacity', () => lettering().haloOpacity, OPACITY),
        this.boxRows(path, 'px'),
        ...extras.map((c) => this.control(c)),
      ],
      { show: `${path}.show` },
    );
  }

  private labelDefaultLayer({ path, fonts }: ControlOf<'labelDefault'>) {
    return this.layer(
      'Default',
      [
        this.fontRow(path, fonts),
        this.styleRow(path),
        this.range(`${path}.size`, 'Size', { step: 0.5, unit: 'px', min: 0 }),
        this.range(`${path}.letterSpacing`, 'Letter spacing', { step: 0.01, unit: 'em' }),
        this.caseRow(path),
        this.range(`${path}.curve`, 'Curve', { step: 0.01 }),
        heading('Halo'),
        this.color('palette.halo', 'Colour'),
        this.range(`${path}.haloWidth`, 'Distance', { step: 0.1, unit: 'px', min: 0 }),
        this.range(`${path}.haloBlur`, 'Blur radius', { step: 0.1, unit: 'px', min: 0 }),
        this.range(`${path}.haloOpacity`, 'Opacity', OPACITY),
        this.boxRows(path, 'px'),
      ],
      { cls: 'lettering-default' },
    );
  }

  private boxRows(path: Path, unit: string) {
    const parent = letteringDefaultFor(path);
    const inherited = () => (parent ? this.get(parent) : null);
    const shapes: [BoxShape, string][] = [['none', 'None'], ['rect', 'Rectangle'], ['rounded', 'Rounded']];
    const input = el('select', { 'aria-label': 'Highlight shape' });
    const box = selectBox(input);
    input.onchange = () => this.set(`${path}.box`, input.value || null);
    const details = el(
      'div',
      { class: 'when' },
      parent ? this.color(`${path}.boxColor`, 'Colour', () => inherited().boxColor) : this.color(`${path}.boxColor`, 'Colour'),
      parent ? this.inheritNumber(`${path}.boxOpacity`, 'Opacity', () => inherited().boxOpacity, OPACITY) : this.range(`${path}.boxOpacity`, 'Opacity', OPACITY),
      parent ? this.inheritNumber(`${path}.boxPadding`, 'Padding', () => inherited().boxPadding, { step: 0.5, unit, min: 0, max: 40 }) : this.range(`${path}.boxPadding`, 'Padding', { step: 0.5, unit, min: 0, max: 40 }),
    );
    this.keepInSync(() => {
      const own: BoxShape | null = this.get(`${path}.box`);
      setChoices(input, [...(parent ? [['', 'Default'] as Choice] : []), ...shapes]);
      input.value = own ?? '';
      box.classList.toggle('inherit', !!parent && own === null);
      const on = (own ?? inherited()?.box) !== 'none';
      details.classList.toggle('muted-rows', !on);
      details.inert = !on;
    });
    return el('div', {}, heading('Highlight'), row('Shape', this.resetButton(`${path}.box`, 'Shape'), box), details);
  }

  private inheritedLettering(path: Path) {
    return this.get(letteringDefaultFor(path) ?? path);
  }

  private inheritNumber(path: Path, label: string, fallback: () => number, { step, unit, min, max }: NumberRange) {
    const { box, sync } = numberBox({ label, step, places: decimals(step), unit, min, max, read: () => this.get(path) ?? fallback(), write: (v) => this.set(path, v) });
    this.keepInSync(() => {
      sync();
      box.classList.toggle('inherit', this.get(path) === null);
    });
    return row(label, this.resetButton(path, label), box);
  }

  private fontRow(path: Path, fonts: () => string[]) {
    const follows = letteringDefaultFor(path) !== null;
    const input = el('select', { 'aria-label': 'Font' });
    const box = selectBox(input);
    input.onchange = () => this.set(`${path}.font`, input.value || null);
    this.keepInSync(() => {
      const font: string | null = this.get(`${path}.font`);
      const list = fonts();
      const families = font && !list.includes(font) ? [font, ...list] : list;
      setChoices(input, [...(follows ? [['', 'Default'] as Choice] : []), ...families.map((family): Choice => [family, family])]);
      input.value = font ?? '';
      box.classList.toggle('inherit', follows && font === null);
    });
    return row('Font', this.resetButton(`${path}.font`, 'Font'), box);
  }

  private styleRow(path: Path) {
    const follows = letteringDefaultFor(path) !== null;
    const styles = [
      ['bold', 'Bold', 'B'],
      ['italic', 'Italic', 'I'],
      ['underline', 'Underline', 'U'],
    ] as const;
    const buttons = styles.map(([key, title, glyph]) => {
      const button = el('button', { type: 'button', class: `type-tool t-${key}`, title, 'aria-label': title }, glyph);
      const own = () => this.get(`${path}.${key}`);
      const on = (): boolean => (follows ? (own() ?? this.inheritedLettering(path)[key]) : own());
      button.onclick = () => {
        const next = !on();
        this.set(`${path}.${key}`, !follows || next !== this.inheritedLettering(path)[key] ? next : null);
      };
      this.keepInSync(() => {
        const pressed = on();
        button.classList.toggle('on', pressed);
        button.setAttribute('aria-pressed', String(pressed));
      });
      return button;
    });
    return row('Style', this.resetButton(styles.map(([key]) => `${path}.${key}`), 'Style'), el('span', { class: 'type-tools', role: 'group', 'aria-label': 'Style' }, ...buttons));
  }

  private caseRow(path: Path) {
    const follows = letteringDefaultFor(path) !== null;
    const cases: [LabelCase, string, HTMLElement | string][] = [
      ['upper', 'Uppercase', 'AB'],
      ['lower', 'Lowercase', 'ab'],
      ['title', 'Title case (as written)', 'Ab'],
      ['small', 'Small caps (capitals, first letter larger)', el('span', { class: 'small-caps' }, 'AB')],
    ];
    const current = (): LabelCase => this.get(`${path}.case`) ?? (follows ? this.inheritedLettering(path).case : null);
    const buttons = cases.map(([key, title, glyph]) => {
      const button = el('button', { type: 'button', class: 'type-tool', role: 'radio', title, 'aria-label': title }, glyph);
      button.onclick = () => this.set(`${path}.case`, !follows || key !== this.inheritedLettering(path).case ? key : null);
      this.keepInSync(() => {
        const checked = current() === key;
        button.classList.toggle('on', checked);
        button.setAttribute('aria-checked', String(checked));
      });
      return button;
    });
    return row('Case', this.resetButton(`${path}.case`, 'Case'), el('span', { class: 'type-tools cases', role: 'radiogroup', 'aria-label': 'Case' }, ...buttons));
  }

  private control(c: Control): HTMLElement {
    switch (c.type) {
      case 'color': return this.color(c.path, c.label);
      case 'range': return this.range(c.path, c.label, c);
      case 'number': return this.number(c.path, c.label, { step: c.step, unit: c.unit, min: c.min, max: c.max, valid: (v) => c.min !== undefined || v > 0 });
      case 'toggle': return this.toggle(c.path, c.label, c.hint);
      case 'select': return this.select(c.path, c.label, c.options);
      case 'text': return this.text(c.path, c.label, c.placeholder);
      case 'inherit': return this.inheritNumber(c.path, c.label, c.fallback, c);
      case 'heading': return heading(c.text);
      case 'note': return this.note(c.text);
      case 'line': return this.lineLayer(c);
      case 'area': return this.areaLayer(c);
      case 'labelClass': return this.labelLayer(c);
      case 'labelDefault': return this.labelDefaultLayer(c);
      case 'group': return this.layer(c.label, c.controls.map((x) => this.control(x)), { show: c.show, cls: c.cls });
      case 'font': return this.fontRow(c.path, c.fonts);
      case 'textStyle': return this.styleRow(c.path);
      case 'textCase': return this.caseRow(c.path);
      case 'textBox': return this.boxRows(c.path, c.unit);
      case 'when': return this.when(c);
      case 'custom': return c.render();
    }
  }
}
