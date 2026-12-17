import { TEXT_SIZE, posterSize, type LabelCase, type PosterLettering, type PosterTextKey, type Settings } from './settings';
import { cssFont, faceFor, loadFonts } from './fonts';
import { cased, charScales } from './labels/style';

// The map sits inside the poster, inset by the margins, which carry a border, a
// title and a footer. drawDecor() is shared by the Preview overlay and the export.

export type Rect = { x: number; y: number; width: number; height: number };
export interface PosterLayout {
  poster: Rect;
  map: Rect;
  /** Screen px per poster inch. */
  pxPerInch: number;
}

/** Fits the poster into the stage with the map area centred, so the map centre is the stage centre. */
export function posterLayout(s: Settings, stageW: number, stageH: number, pad = 36): PosterLayout {
  const m = s.poster.margins;
  const { width: W, height: H } = posterSize(s);
  const l = Math.min(m.left, W * 0.45), r = Math.min(m.right, W * 0.45);
  const t = Math.min(m.top, H * 0.45), b = Math.min(m.bottom, H * 0.45);
  const mapW = W - l - r, mapH = H - t - b;
  // Room needed so the poster fits even though the map (not the poster) is centred.
  const needW = mapW + 2 * Math.max(l, r), needH = mapH + 2 * Math.max(t, b);
  const k = Math.min((stageW - 2 * pad) / needW, (stageH - 2 * pad) / needH);
  const mw = Math.round(mapW * k), mh = Math.round(mapH * k);
  const mx = (stageW - mw) / 2, my = (stageH - mh) / 2;
  return {
    map: { x: mx, y: my, width: mw, height: mh },
    poster: { x: mx - l * k, y: my - t * k, width: W * k, height: H * k },
    pxPerInch: s.export.unit === 'in' ? k : k * 2.54,
  };
}

export function currentMonthYear() {
  return new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

interface Lettering {
  face: string;
  size: number; // px
  spacing: number; // px between letters
  case: LabelCase;
  underline: boolean;
  curve: number; // -1..1, positive bows upward ∩
}

/** A line's lettering: its own values where it has them, the Text Default's (poster.style) otherwise. */
export function posterLook(s: Settings, k: PosterTextKey): PosterLettering {
  const d = s.poster.style, t = s.poster[k];
  return {
    font: t.font ?? d.font,
    bold: t.bold ?? d.bold,
    italic: t.italic ?? d.italic,
    underline: t.underline ?? d.underline,
    case: t.case ?? d.case,
    size: t.size ?? d.size * TEXT_SIZE[k],
    letterSpacing: t.letterSpacing ?? d.letterSpacing,
    curve: t.curve ?? d.curve,
  };
}

const lettering = (t: PosterLettering, size: number): Lettering => ({
  face: faceFor(t.font, t.bold, t.italic),
  size,
  spacing: t.letterSpacing * size,
  case: t.case,
  underline: t.underline,
  curve: t.curve,
});

/** Each letter (cased, small caps smaller) with its advance, the set width, and how far a curve bends it, as labels do (labels/fit.ts). */
function setLetters(ctx: CanvasRenderingContext2D, text: string, l: Lettering) {
  const letters = charScales(text, l.case).map(({ ch, scale }) => {
    ctx.font = cssFont(l.face, l.size * scale);
    return { ch, font: ctx.font, width: ctx.measureText(ch).width };
  });
  const width = letters.reduce((a, b) => a + b.width, 0) + l.spacing * Math.max(0, letters.length - 1);
  return { letters, width, sag: l.curve * width * 0.12 };
}

/** Ink above and below the baseline at the text's middle, curve included, for optical centring. */
function inkExtent(ctx: CanvasRenderingContext2D, text: string, l: Lettering) {
  ctx.font = cssFont(l.face, l.size);
  const m = ctx.measureText(cased(text, l.case));
  const { width, sag } = setLetters(ctx, text, l);
  return { ascent: m.actualBoundingBoxAscent + Math.max(0, -sag), descent: m.actualBoundingBoxDescent + Math.max(0, sag), width, sag };
}

/** Draws text aligned left/center/right at x, its middle on baseline y: spaced, cased, bent along the curve, underlined if asked. */
function spacedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, l: Lettering, align: 'left' | 'center' | 'right') {
  const { letters, width, sag } = setLetters(ctx, text, l);
  const start = align === 'left' ? x : align === 'right' ? x - width : x - width / 2;
  const half = width / 2;
  // Height and slope of the baseline at u px from the middle: a parabola whose ends sit `sag` below it.
  const along = (u: number) => (half ? { dy: (sag * u * u) / (half * half), slope: (2 * sag * u) / (half * half) } : { dy: 0, slope: 0 });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  let cx = start;
  for (const { ch, font, width: w } of letters) {
    const u = cx + w / 2 - (start + half);
    const { dy, slope } = along(u);
    ctx.font = font;
    ctx.save();
    ctx.translate(start + half + u, y + dy);
    ctx.rotate(Math.atan(slope));
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    cx += w + l.spacing;
  }
  if (l.underline) {
    const drop = l.size * 0.12, thick = Math.max(1, l.size * 0.05);
    if (!sag) ctx.fillRect(start, y + drop, width, thick);
    else {
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) {
        const u = -half + (width * i) / 24;
        ctx.lineTo(start + half + u, y + along(u).dy + drop + thick / 2);
      }
      ctx.lineWidth = thick;
      ctx.strokeStyle = ctx.fillStyle;
      ctx.stroke();
    }
  }
}

/** Paints margins, border, title and footer in canvas px; `s` must be effective settings. */
export async function drawDecor(ctx: CanvasRenderingContext2D, s: Settings, poster: Rect, map: Rect, pxPerInch: number) {
  const P = s.poster;
  const look = { title: posterLook(s, 'title'), subtitle: posterLook(s, 'subtitle'), credits: posterLook(s, 'credits'), date: posterLook(s, 'date') };
  await loadFonts(Object.values(look).map((t) => faceFor(t.font, t.bold, t.italic)));
  const pt = (v: number) => (v / 72) * pxPerInch;
  ctx.save();

  // Margins are pure white with no grain, so nothing is printed there.
  ctx.beginPath();
  ctx.rect(poster.x, poster.y, poster.width, poster.height);
  ctx.rect(map.x, map.y, map.width, map.height);
  ctx.fillStyle = '#ffffff';
  ctx.fill('evenodd');

  // Neatline: a single rule, or a thin inner and heavy outer rule like engraved maps.
  ctx.strokeStyle = P.textColor;
  const bw = Math.max(0.5, pt(P.borderWidth));
  const borderOut = P.border === 'double' ? bw * 6.5 : P.border === 'single' ? bw : 0;
  // Place only draws its own edge along the limits (limits.ts) instead of a rule round the map area.
  const neatline = !(s.target.placeOnly && s.target.limits.length);
  if (P.border !== 'none' && neatline) {
    ctx.lineWidth = bw;
    ctx.strokeRect(map.x - bw / 2, map.y - bw / 2, map.width + bw, map.height + bw);
  }
  if (P.border === 'double' && neatline) {
    const gap = bw * 4;
    ctx.lineWidth = bw * 2.5;
    ctx.strokeRect(map.x - gap - bw * 1.25, map.y - gap - bw * 1.25, map.width + 2 * gap + bw * 2.5, map.height + 2 * gap + bw * 2.5);
  }

  ctx.fillStyle = P.textColor;
  const alignX = (a: 'left' | 'center' | 'right') => (a === 'left' ? map.x : a === 'right' ? map.x + map.width : poster.x + poster.width / 2);

  // Title and subtitle, centred as one block on their ink between the poster's top edge and the border.
  const T = P.title, S = P.subtitle;
  const heads = [
    { text: T.show ? (T.text || s.labels.searchedName).trim() : '', l: lettering(look.title, pt(look.title.size)) },
    { text: S.show ? S.text.trim() : '', l: lettering(look.subtitle, pt(look.subtitle.size)) },
  ]
    .filter((h) => h.text)
    .map((h) => ({ ...h, ink: inkExtent(ctx, h.text, h.l) }));
  if (heads.length) {
    const gap = heads.length > 1 ? heads[1].l.size * 0.6 : 0;
    const block = heads.reduce((a, h) => a + h.ink.ascent + h.ink.descent, gap);
    const bandTop = poster.y, bandBottom = map.y - borderOut;
    let y = (bandTop + bandBottom) / 2 - block / 2 + pt(T.offset);
    for (const h of heads) {
      spacedText(ctx, h.text, alignX(T.align), y + h.ink.ascent, h.l, T.align);
      y += h.ink.ascent + h.ink.descent + gap;
    }
  }

  // Credits left and date right, each a set gap below the border (inside the map if there's no room).
  const C = P.credits, D = P.date;
  const credit = C.text || DEFAULT_ATTRIBUTION;
  const date = D.text || currentMonthYear();
  const cl = lettering(look.credits, pt(look.credits.size)), dl = lettering(look.date, pt(look.date.size));
  // The credit wraps at its " · " separators where it would run into the date.
  const room = map.width - (D.show ? inkExtent(ctx, date, dl).width + cl.size * 2 : 0);
  const lines: string[] = [];
  for (const part of C.show ? credit.split(' · ') : []) {
    const last = lines[lines.length - 1];
    if (last && setLetters(ctx, `${last} · ${part}`, cl).width <= room) lines[lines.length - 1] = `${last} · ${part}`;
    else lines.push(part);
  }
  const foot = (t: { offset: number }, lines: string[], l: Lettering, align: 'left' | 'right') => {
    if (!lines.length) return;
    const lh = l.size * 1.25;
    // Baselines sit a cap height below the gap, so credits and date in the same lettering line up.
    ctx.font = cssFont(l.face, l.size);
    const ascent = ctx.measureText('H').actualBoundingBoxAscent + Math.max(0, -setLetters(ctx, lines[0], l).sag);
    const descent = inkExtent(ctx, lines[lines.length - 1], l).descent;
    const below = map.y + map.height + borderOut + pt(t.offset);
    const span = (lines.length - 1) * lh;
    const fits = below + ascent + span + descent <= poster.y + poster.height;
    const inset = fits ? 0 : l.size * 0.8;
    const first = fits ? below + ascent : map.y + map.height - inset - descent - span;
    const x = align === 'left' ? map.x + inset : map.x + map.width - inset;
    lines.forEach((line, i) => spacedText(ctx, line, x, first + i * lh, l, align));
  };
  if (D.show) foot(D, [date], dl, 'right');
  foot(C, lines, cl, 'left');
  ctx.restore();
}

// Print credit per each project's guidelines: OpenStreetMap needs its ODbL licence and the printed
// URL openstreetmap.org/copyright; OpenMapTiles asks for "© OpenMapTiles" with openmaptiles.org;
// OpenFreeMap has no formal requirement and is credited as in its own examples.
export const DEFAULT_ATTRIBUTION =
  'Map data © OpenStreetMap contributors, ODbL · openstreetmap.org/copyright · © OpenMapTiles · openmaptiles.org · Tiles by OpenFreeMap';
