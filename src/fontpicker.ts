import { el, row, selectBox } from './ui';
import { ICONS, icon } from './icons';

interface Family {
  family: string;
  category: string;
  variants: { id: string; label: string }[];
  popularity: number; // rank, lower = more popular
}

// All first, then alphabetical, as in every other list.
const CATEGORIES = ['All', 'Display', 'Handwriting', 'Monospace', 'Sans Serif', 'Serif'];
const RESULTS = 10;

/**
 * Search Google Fonts, preview families in their own face, and add a weight as a map font (via the dev server).
 * Laid out in the panel's own rows: a search box, a Category select, then one row per family with its add
 * button in the reset column and its weight in the control column; once added, Use for applies it.
 */
export function createFontPicker(opts: {
  targets: { label: string; path: string }[];
  onAdded: (name: string, fonts: string[]) => void | Promise<void>;
  onAssign: (path: string, name: string) => void;
}): HTMLElement {
  let catalog: Family[] | null = null;
  const query = el('input', { type: 'search', placeholder: 'Search Google Fonts…', 'aria-label': 'Search Google Fonts', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
  const category = el('select', { 'aria-label': 'Category' }, ...CATEGORIES.map((c) => el('option', { value: c }, c))) as HTMLSelectElement;
  category.value = 'Serif';
  const list = el('div', { class: 'font-results' });
  const status = el('div', { class: 'font-status' });
  const loadedPreviews = new Set<string>();
  const note = (text: string) => el('p', { class: 'note' }, text);
  const say = (text: string) => status.replaceChildren(...(text ? [note(text)] : []));

  async function ensureCatalog() {
    if (catalog) return catalog;
    say('Loading the Google Fonts catalogue…');
    try {
      const r = await fetch('/api/google-fonts');
      if (!r.ok) throw new Error();
      catalog = (await r.json()) as Family[];
      catalog.sort((a, b) => a.popularity - b.popularity);
      say('');
    } catch {
      say('Adding fonts needs the dev server (npm run dev) and an internet connection.');
      catalog = [];
    }
    return catalog;
  }

  function preview(family: string) {
    if (loadedPreviews.has(family)) return;
    loadedPreviews.add(family);
    // &text= limits the download to the glyphs of the family name.
    const href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}&text=${encodeURIComponent(family)}&display=swap`;
    document.head.append(el('link', { rel: 'stylesheet', href }));
  }

  // After adding: the font is in every Font list; Use for sets it on one of this section's texts.
  function added(name: string) {
    const use = el('select', { 'aria-label': `Use ${name} for` }, el('option', { value: '' }, 'Choose…'), ...opts.targets.map((t) => el('option', { value: t.path }, t.label))) as HTMLSelectElement;
    use.onchange = () => {
      if (!use.value) return;
      opts.onAssign(use.value, name);
      use.value = '';
    };
    status.replaceChildren(note(`Added “${name}”. It is now in every Font list.`), row('Use for', null, selectBox(use)));
  }

  async function add(f: Family, variant: Family['variants'][number], btn: HTMLButtonElement) {
    btn.disabled = true;
    say(`Adding ${f.family} ${variant.label}…`);
    try {
      const r = await fetch('/api/fonts/add', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ family: f.family, variant: variant.id }) });
      const res = await r.json();
      if (!r.ok) throw new Error(res.error);
      await opts.onAdded(res.name, res.fonts);
      added(res.name);
    } catch (e) {
      say(`Couldn’t add the font. ${(e as Error).message}`);
    } finally {
      btn.disabled = false;
    }
  }

  async function render() {
    const cat = await ensureCatalog();
    const q = query.value.trim().toLowerCase();
    const matches = cat.filter((f) => (category.value === 'All' || f.category === category.value) && (!q || f.family.toLowerCase().includes(q))).slice(0, RESULTS);
    list.replaceChildren(
      ...matches.map((f) => {
        preview(f.family);
        const variant = el('select', { 'aria-label': `${f.family} weight` }, ...f.variants.map((v) => el('option', { value: v.id }, v.label))) as HTMLSelectElement;
        if (f.variants.some((v) => v.id === '400')) variant.value = '400';
        const btn = el('button', { type: 'button', class: 'reset add', title: `Add ${f.family}`, 'aria-label': `Add ${f.family}` }, icon(ICONS.plus)) as HTMLButtonElement;
        btn.onclick = () => add(f, f.variants.find((v) => v.id === variant.value)!, btn);
        return el('div', { class: 'row font-row' }, el('span', { class: 'font-name', style: `font-family:'${f.family}',serif`, title: f.family }, f.family), btn, selectBox(variant));
      }),
    );
    if (!matches.length && cat.length) list.replaceChildren(note('No matches.'));
  }

  let t = 0;
  query.oninput = () => {
    clearTimeout(t);
    t = window.setTimeout(render, 200);
  };
  query.onfocus = () => !list.childElementCount && render();
  query.onkeydown = (e) => e.key === 'Enter' && (clearTimeout(t), render());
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
