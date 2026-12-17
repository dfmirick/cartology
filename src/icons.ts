// Line icons on a 16-unit grid, drawn with a 1.5 stroke and round ends.

export const ICONS = {
  search: 'M10.5 10.5L13.5 13.5M11.5 7a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0z',
  reset: 'M3.5 8a4.5 4.5 0 1 0 1.32-3.18M3.5 2.5v2.75h2.75',
  up: 'M4.5 9.5L8 6l3.5 3.5',
  down: 'M4.5 6.5L8 10l3.5-3.5',
  right: 'M6.5 4.5L10 8l-3.5 3.5',
  check: 'M3.5 8.5l3 3 6-6.5',
  plus: 'M8 3.5v9M3.5 8h9',
  info: 'M8 7.25v3.75M8 5h.01M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0z',

  // Section icons
  size: 'M9.5 2.5h4v4M13.5 2.5L9.5 6.5M6.5 13.5h-4v-4M2.5 13.5l4-4', // corner arrows
  layout: 'M3.5 2.5h9v11h-9zM5.5 4.5h5v5h-5zM6 11.5h4', // poster: map frame and title line
  title: 'M4 3h8M8 3v6.5M3.5 13h3M9.5 13h3', // a T over credit and date marks
  colour: 'M8 2.5c2.4 2.8 4 5 4 7a4 4 0 0 1-8 0c0-2 1.6-4.2 4-7z', // a drop of ink
  water: 'M2 6c1.5-1.33 3-1.33 4 0s2.5 1.33 4 0 2.5-1.33 4 0M2 10.5c1.5-1.33 3-1.33 4 0s2.5 1.33 4 0 2.5-1.33 4 0', // two waves
  land: 'M1.5 13.5h13M1.5 13.5C3 10 4.25 8.5 5.5 8.5S8 10 9.5 13.5M6.5 10.5C8 7 9.25 5 10.75 5S13.25 7.5 14.5 13.5', // two hills
  buildings: 'M2 13.5h12M3.5 13.5v-6h4v6M7.5 13.5v-10h5v10M9.5 6h1M9.5 8.5h1M9.5 11h1', // two buildings
  roads: 'M14.5 6.5L6.5 14.5M9.5 1.5L1.5 9.5M3.75 12.25l1.4-1.4M7.3 8.7l1.4-1.4M10.85 5.15l1.4-1.4', // a road at 45° with a dashed centre line
  borders: 'M2.5 5.5v-3h3M7.5 2.5h1M10.5 2.5h3v3M13.5 7.5v1M13.5 10.5v3h-3M8.5 13.5h-1M5.5 13.5h-3v-3M2.5 8.5v-1', // a dash-dot boundary
  labels: 'M2.5 3.5a1 1 0 0 1 1-1h4.4l5.6 5.6-5.4 5.4-5.6-5.6zM5.75 5.75h.01', // a tag
  placement: 'M8 2v3M8 11v3M2 8h3M11 8h3M11 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', // crosshair
} as const;

/** An inline SVG icon; decorative unless the caller labels the control around it. */
export function icon(d: string, size = 16): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, String(v));
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

/** Material Symbols (Outlined, weight 400) glyphs: filled paths on their 960-unit grid. */
export const MATERIAL = {
  map: 'm600-120-240-84-186 72q-20 8-37-4.5T120-170v-560q0-13 7.5-23t20.5-15l212-72 240 84 186-72q20-8 37 4.5t17 33.5v560q0 13-7.5 23T812-192l-212 72Zm-40-98v-468l-160-56v468l160 56Zm80 0 120-40v-474l-120 46v468Zm-440-10 120-46v-468l-120 40v474Zm440-458v468-468Zm-320-56v468-468Z', // outlined, as in the favicon
  upload: 'M440-320v-326L336-542l-56-58 200-200 200 200-56 58-104-104v326h-80ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z',
} as const;

/** An inline Material Symbols icon; decorative unless the caller labels the control around it. */
export function materialIcon(d: string, size = 18): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 -960 960 960', fill: 'currentColor', 'aria-hidden': 'true' })) svg.setAttribute(k, String(v));
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}
