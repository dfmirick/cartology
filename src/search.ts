import * as maplibregl from 'maplibre-gl';
import type { Map as MLMap } from 'maplibre-gl';
import { el } from './ui';
import { ICONS, icon } from './icons';
import type { Rect } from './poster';

interface Hit {
  display_name: string;
  lat: string;
  lon: string;
  boundingbox: [south: string, north: string, west: string, east: string];
  geojson?: { type: string; coordinates: unknown };
}

const NOMINATIM_SEARCH = 'https://nominatim.openstreetmap.org/search?format=json&limit=6&polygon_geojson=1&polygon_threshold=0.0005&q=';
const FRAME_INSET = 24;
const UNFITTED_ZOOM = 13;
const MAX_ZOOM = 15;

function limitsOf(hit: Hit): number[][][][] {
  const g = hit.geojson;
  if (g?.type === 'Polygon') return [g.coordinates as number[][][]];
  if (g?.type === 'MultiPolygon') return g.coordinates as number[][][][];
  return [];
}

const message = (text: string) => el('li', { class: 'muted' }, text);

export function createSearch(map: MLMap, getFrame: () => Rect, stage: HTMLElement, onPick: (name: string, at: [number, number], zoom: number, limits: number[][][][]) => void): HTMLElement {
  const input = el('input', { type: 'search', placeholder: 'Search a place, then Enter', 'aria-label': 'Search a place' });
  const results = el('ul', { class: 'search-results', hidden: '' });
  const form = el('form', { class: 'search', role: 'search' }, el('label', { class: 'search-field' }, icon(ICONS.search), input), results);
  const close = () => {
    results.hidden = true;
  };

  function go(hit: Hit) {
    close();
    const names = hit.display_name.split(',');
    input.value = names.slice(0, 2).join(',');
    const [south, north, west, east] = hit.boundingbox.map(Number);
    const frame = getFrame();
    const insetToFrame = {
      top: frame.y + FRAME_INSET,
      left: frame.x + FRAME_INSET,
      bottom: stage.clientHeight - frame.y - frame.height + FRAME_INSET,
      right: stage.clientWidth - frame.x - frame.width + FRAME_INSET,
    };
    const camera = map.cameraForBounds(new maplibregl.LngLatBounds([west, south], [east, north]), { padding: insetToFrame });
    onPick(names[0].trim(), [+hit.lon, +hit.lat], Math.min(camera?.zoom ?? UNFITTED_ZOOM, MAX_ZOOM), limitsOf(hit));
  }

  const resultItem = (hit: Hit) => {
    const names = hit.display_name.split(',');
    const item = el('li', { tabindex: '0' }, el('b', {}, names[0]), el('span', {}, names.slice(1, 4).join(',')));
    item.onclick = () => go(hit);
    item.onkeydown = (e) => {
      if (e.key === 'Enter') go(hit);
    };
    return item;
  };

  let latest = 0;
  form.onsubmit = async (event) => {
    event.preventDefault();
    const query = input.value.trim();
    if (!query) return;
    const ticket = ++latest;
    results.replaceChildren(message('Searching…'));
    results.hidden = false;
    try {
      const response = await fetch(`${NOMINATIM_SEARCH}${encodeURIComponent(query)}`);
      if (!response.ok) throw new Error();
      const hits: Hit[] = await response.json();
      if (ticket !== latest) return;
      if (!hits.length) {
        results.replaceChildren(message('No matches.'));
        return;
      }
      if (hits.length === 1) return go(hits[0]);
      results.replaceChildren(...hits.map(resultItem));
    } catch {
      if (ticket === latest) results.replaceChildren(message('Search failed. Check your connection.'));
    }
  };
  form.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || results.hidden) return;
    close();
    input.focus();
  });
  document.addEventListener('click', (e) => !form.contains(e.target as Node) && close());
  return form;
}
