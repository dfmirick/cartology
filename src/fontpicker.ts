import { el, row, selectBox } from './ui';
import { ICONS, icon } from './icons';

interface Variant {
  id: string;
  label: string;
}

interface Family {
  family: string;
  category: string;
  variants: Variant[];
  popularity: number;
}

const CATEGORIES = ['All', 'Display', 'Handwriting', 'Monospace', 'Sans Serif', 'Serif'];
const MAX_RESULTS = 10;
const SEARCH_DELAY = 200;
const REGULAR_WEIGHT = '400';

const note = (text: string) => el('p', { class: 'note' }, text);
const nameOnlyStylesheet = (family: string) => `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}&text=${encodeURIComponent(family)}&display=swap`;

export function createFontPicker(opts: {
  targets: { label: string; path: string }[];
  onAdded: (name: string, fonts: string[]) => void | Promise<void>;
  onAssign: (path: string, name: string) => void;
}): HTMLElement {
  let catalog: Family[] | null = null;
  let searchTimer = 0;
  const previewed = new Set<string>();
  const query = el('input', { type: 'search', placeholder: 'Search Google Fonts…', 'aria-label': 'Search Google Fonts', autocomplete: 'off', spellcheck: 'false' });
  const category = el('select', { 'aria-label': 'Category' }, ...CATEGORIES.map((c) => el('option', { value: c }, c)));
  category.value = 'Serif';
  const list = el('div', { class: 'font-results' });
  const status = el('div', { class: 'font-status' });
  const say = (text: string) => status.replaceChildren(...(text ? [note(text)] : []));

  async function ensureCatalog() {
    if (catalog) return catalog;
    say('Loading the Google Fonts catalogue…');
    try {
      const response = await fetch('/api/google-fonts');
      if (!response.ok) throw new Error();
      catalog = ((await response.json()) as Family[]).sort((a, b) => a.popularity - b.popularity);
      say('');
      return catalog;
    } catch {
      say('Adding fonts needs the dev server (npm run dev) and an internet connection.');
      return [];
    }
  }

  function preview(family: string) {
    if (previewed.has(family)) return;
    previewed.add(family);
    document.head.append(el('link', { rel: 'stylesheet', href: nameOnlyStylesheet(family) }));
  }

  function offerUse(name: string) {
    const use = el('select', { 'aria-label': `Use ${name} for` }, el('option', { value: '' }, 'Choose…'), ...opts.targets.map((t) => el('option', { value: t.path }, t.label)));
    use.onchange = () => {
      if (!use.value) return;
      opts.onAssign(use.value, name);
      use.value = '';
    };
    status.replaceChildren(note(`Added “${name}”. It is now in every Font list.`), row('Use for', null, selectBox(use)));
  }

  async function add(font: Family, variant: Variant, button: HTMLButtonElement) {
    button.disabled = true;
    say(`Adding ${font.family} ${variant.label}…`);
    try {
      const response = await fetch('/api/fonts/add', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ family: font.family, variant: variant.id }) });
      const result = await response.json().catch(() => ({ error: response.statusText }));
      if (!response.ok) throw new Error(result.error);
      await opts.onAdded(result.name, result.fonts);
      offerUse(result.name);
    } catch (e) {
      say(`Couldn’t add the font. ${(e as Error).message}`);
    } finally {
      button.disabled = false;
    }
  }

  function resultRow(font: Family) {
    preview(font.family);
    const weight = el('select', { 'aria-label': `${font.family} weight` }, ...font.variants.map((v) => el('option', { value: v.id }, v.label)));
    if (font.variants.some((v) => v.id === REGULAR_WEIGHT)) weight.value = REGULAR_WEIGHT;
    const button = el('button', { type: 'button', class: 'reset add', title: `Add ${font.family}`, 'aria-label': `Add ${font.family}` }, icon(ICONS.plus));
    button.onclick = () => add(font, font.variants.find((v) => v.id === weight.value)!, button);
    return el('div', { class: 'row font-row' }, el('span', { class: 'font-name', style: `font-family:'${font.family}',serif`, title: font.family }, font.family), button, selectBox(weight));
  }

  async function render() {
    const families = await ensureCatalog();
    const q = query.value.trim().toLowerCase();
    const matches = families.filter((f) => (category.value === 'All' || f.category === category.value) && (!q || f.family.toLowerCase().includes(q))).slice(0, MAX_RESULTS);
    list.replaceChildren(...matches.map((font) => resultRow(font)));
    if (!matches.length && families.length) list.replaceChildren(note('No matches.'));
  }

  const renderNow = () => {
    clearTimeout(searchTimer);
    render();
  };
  query.oninput = () => {
    clearTimeout(searchTimer);
    searchTimer = window.setTimeout(render, SEARCH_DELAY);
  };
  query.onfocus = () => {
    if (!list.childElementCount) render();
  };
  query.onkeydown = (e) => {
    if (e.key === 'Enter') renderNow();
  };
  category.onchange = render;

  return el(
    'div',
    { class: 'fontpicker' },
    el('label', { class: 'box wide' }, icon(ICONS.search, 13), query),
    row('Category', null, selectBox(category)),
    list,
    status,
  );
}
