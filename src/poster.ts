import { TEXT_SIZE, posterSize, type BoxShape, type LabelCase, type PosterLettering, type PosterTextKey, type Settings } from './settings';
import { cssFont, faceFor, loadFonts } from './fonts';
import { alongCurve, boxOutline, cased, charScales } from './labels/style';

export type Rect = { x: number; y: number; width: number; height: number };
export interface PosterLayout {
  poster: Rect;
  map: Rect;
  pxPerInch: number;
}

type Align = 'left' | 'center' | 'right';

interface Lettering {
  face: string;
  size: number;
  spacing: number;
  case: LabelCase;
  underline: boolean;
  curve: number;
  box: { shape: BoxShape; color: string; opacity: number; padding: number };
}

export const DEFAULT_ATTRIBUTION =
  'Map data © OpenStreetMap contributors, ODbL · openstreetmap.org/copyright · © OpenMapTiles · openmaptiles.org · Tiles by OpenFreeMap';

const POSTER_TEXTS: PosterTextKey[] = ['title', 'subtitle', 'credits', 'date'];
const MAX_MARGIN_SHARE = 0.45;
const CREDIT_SEPARATOR = ' · ';
const UNDERLINE_SEGMENTS = 24;

export function posterMargins(s: Settings, width: number, height: number) {
  const m = s.poster.margins;
  const left = Math.min(m.left, width * MAX_MARGIN_SHARE), right = Math.min(m.right, width * MAX_MARGIN_SHARE);
  const top = Math.min(m.top, height * MAX_MARGIN_SHARE), bottom = Math.min(m.bottom, height * MAX_MARGIN_SHARE);
  return { left, right, top, bottom, mapWidth: width - left - right, mapHeight: height - top - bottom };
}

export function posterLayout(s: Settings, stageW: number, stageH: number, pad = 36): PosterLayout {
  const { width: W, height: H } = posterSize(s);
  const { left, right, top, bottom, mapWidth, mapHeight } = posterMargins(s, W, H);
  const centredWidth = mapWidth + 2 * Math.max(left, right), centredHeight = mapHeight + 2 * Math.max(top, bottom);
  const scale = Math.min((stageW - 2 * pad) / centredWidth, (stageH - 2 * pad) / centredHeight);
  const mw = Math.round(mapWidth * scale), mh = Math.round(mapHeight * scale);
  const mx = (stageW - mw) / 2, my = (stageH - mh) / 2;
  return {
    map: { x: mx, y: my, width: mw, height: mh },
    poster: { x: mx - left * scale, y: my - top * scale, width: W * scale, height: H * scale },
    pxPerInch: s.export.unit === 'in' ? scale : scale * 2.54,
  };
}

export function currentMonthYear() {
  return new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function posterLook(s: Settings, k: PosterTextKey): PosterLettering {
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
    box: t.box ?? d.box,
    boxColor: t.boxColor ?? d.boxColor,
    boxOpacity: t.boxOpacity ?? d.boxOpacity,
    boxPadding: t.boxPadding ?? d.boxPadding,
  };
}

const faceOf = (t: PosterLettering) => faceFor(t.font, t.bold, t.italic);

function letteringAt(t: PosterLettering, size: number, padding: number): Lettering {
  return { face: faceOf(t), size, spacing: t.letterSpacing * size, case: t.case, underline: t.underline, curve: t.curve, box: { shape: t.box, color: t.boxColor, opacity: t.boxOpacity, padding } };
}

function setLetters(ctx: CanvasRenderingContext2D, text: string, l: Lettering) {
  const letters = charScales(text, l.case).map(({ ch, scale }) => {
    ctx.font = cssFont(l.face, l.size * scale);
    return { ch, font: ctx.font, width: ctx.measureText(ch).width };
  });
  const width = letters.reduce((a, b) => a + b.width, 0) + l.spacing * Math.max(0, letters.length - 1);
  return { letters, width, sag: l.curve * width * 0.12 };
}

function inkExtent(ctx: CanvasRenderingContext2D, text: string, l: Lettering) {
  ctx.font = cssFont(l.face, l.size);
  const m = ctx.measureText(cased(text, l.case));
  const { width, sag } = setLetters(ctx, text, l);
  return { ascent: m.actualBoundingBoxAscent + Math.max(0, -sag), descent: m.actualBoundingBoxDescent + Math.max(0, sag), width };
}

function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, l: Lettering, align: Align) {
  const { letters, width, sag } = setLetters(ctx, text, l);
  const start = align === 'left' ? x : align === 'right' ? x - width : x - width / 2;
  const half = width / 2;
  const middle = start + half;
  const arcAt = (u: number) => (half ? { dy: (sag * u * u) / (half * half), slope: (2 * sag * u) / (half * half) } : { dy: 0, slope: 0 });
  const drop = l.size * 0.12, thick = Math.max(1, l.size * 0.05);
  if (l.box.shape !== 'none') drawBox(ctx, text, l, half, (u) => ({ x: middle + u, y: y + arcAt(u).dy, slope: arcAt(u).slope }), l.underline ? drop + thick : 0);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  let cx = start;
  for (const { ch, font, width: w } of letters) {
    const u = cx + w / 2 - middle;
    const { dy, slope } = arcAt(u);
    ctx.font = font;
    ctx.save();
    ctx.translate(middle + u, y + dy);
    ctx.rotate(Math.atan(slope));
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    cx += w + l.spacing;
  }
  if (!l.underline) return;
  if (!sag) {
    ctx.fillRect(start, y + drop, width, thick);
    return;
  }
  ctx.beginPath();
  for (let i = 0; i <= UNDERLINE_SEGMENTS; i++) {
    const u = -half + (width * i) / UNDERLINE_SEGMENTS;
    ctx.lineTo(middle + u, y + arcAt(u).dy + drop + thick / 2);
  }
  ctx.lineWidth = thick;
  ctx.strokeStyle = ctx.fillStyle;
  ctx.stroke();
}

function drawBox(ctx: CanvasRenderingContext2D, text: string, l: Lettering, half: number, base: (u: number) => { x: number; y: number; slope: number }, underlineReach: number) {
  ctx.font = cssFont(l.face, l.size);
  const capHeight = ctx.measureText('H').actualBoundingBoxAscent;
  const descent = Math.max(ctx.measureText(cased(text, l.case)).actualBoundingBoxDescent, underlineReach);
  const p = l.box.padding;
  ctx.save();
  ctx.globalAlpha *= l.box.opacity;
  ctx.fillStyle = l.box.color;
  ctx.beginPath();
  for (const [u, v] of boxOutline(-half - p, half + p, -capHeight - p, descent + p, l.box.shape)) ctx.lineTo(...alongCurve(u, v, base));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function whitenMargins(ctx: CanvasRenderingContext2D, poster: Rect, map: Rect) {
  ctx.beginPath();
  ctx.rect(poster.x, poster.y, poster.width, poster.height);
  ctx.rect(map.x, map.y, map.width, map.height);
  ctx.fillStyle = '#ffffff';
  ctx.fill('evenodd');
}

function drawNeatline(ctx: CanvasRenderingContext2D, map: Rect, bw: number, double: boolean) {
  ctx.lineWidth = bw;
  ctx.strokeRect(map.x - bw / 2, map.y - bw / 2, map.width + bw, map.height + bw);
  if (!double) return;
  const gap = bw * 4;
  ctx.lineWidth = bw * 2.5;
  ctx.strokeRect(map.x - gap - bw * 1.25, map.y - gap - bw * 1.25, map.width + 2 * gap + bw * 2.5, map.height + 2 * gap + bw * 2.5);
}

function drawHeadings(ctx: CanvasRenderingContext2D, headings: { text: string; lettering: Lettering }[], x: number, align: Align, bandMiddle: number, offset: number) {
  const inked = headings.filter((h) => h.text).map((h) => ({ ...h, ink: inkExtent(ctx, h.text, h.lettering) }));
  const gap = inked.length > 1 ? inked[1].lettering.size * 0.6 : 0;
  const block = inked.reduce((a, h) => a + h.ink.ascent + h.ink.descent, gap);
  let y = bandMiddle - block / 2 + offset;
  for (const h of inked) {
    drawText(ctx, h.text, x, y + h.ink.ascent, h.lettering, align);
    y += h.ink.ascent + h.ink.descent + gap;
  }
}

function wrapCredit(ctx: CanvasRenderingContext2D, credit: string, l: Lettering, room: number) {
  const lines: string[] = [];
  for (const part of credit.split(CREDIT_SEPARATOR)) {
    const last = lines.at(-1);
    const joined = last && `${last}${CREDIT_SEPARATOR}${part}`;
    if (joined && setLetters(ctx, joined, l).width <= room) lines[lines.length - 1] = joined;
    else lines.push(part);
  }
  return lines;
}

function drawFootLines(ctx: CanvasRenderingContext2D, lines: string[], l: Lettering, align: 'left' | 'right', top: number, posterBottom: number, map: Rect) {
  if (!lines.length) return;
  const lineHeight = l.size * 1.25;
  ctx.font = cssFont(l.face, l.size);
  const capHeight = ctx.measureText('H').actualBoundingBoxAscent;
  const ascent = capHeight + Math.max(0, -setLetters(ctx, lines[0], l).sag);
  const descent = inkExtent(ctx, lines[lines.length - 1], l).descent;
  const span = (lines.length - 1) * lineHeight;
  const fits = top + ascent + span + descent <= posterBottom;
  const inset = fits ? 0 : l.size * 0.8;
  const first = fits ? top + ascent : map.y + map.height - inset - descent - span;
  const x = align === 'left' ? map.x + inset : map.x + map.width - inset;
  lines.forEach((line, i) => drawText(ctx, line, x, first + i * lineHeight, l, align));
}

export async function drawDecor(ctx: CanvasRenderingContext2D, s: Settings, poster: Rect, map: Rect, pxPerInch: number) {
  const looks = POSTER_TEXTS.map((k) => posterLook(s, k));
  await loadFonts(looks.map(faceOf));
  const P = s.poster;
  const pt = (v: number) => (v / 72) * pxPerInch;
  const [title, subtitle, credits, date] = looks.map((t) => letteringAt(t, pt(t.size), pt(t.boxPadding)));
  const bw = Math.max(0.5, pt(P.borderWidth));
  const borderReach = P.border === 'double' ? bw * 6.5 : P.border === 'single' ? bw : 0;
  const edgeAlongLimits = s.target.placeOnly && s.target.limits.length > 0;
  const footTop = (offset: number) => map.y + map.height + borderReach + pt(offset);

  ctx.save();
  whitenMargins(ctx, poster, map);
  ctx.strokeStyle = P.textColor;
  if (P.border !== 'none' && !edgeAlongLimits) drawNeatline(ctx, map, bw, P.border === 'double');
  ctx.fillStyle = P.textColor;

  const headings = [
    { text: P.title.show ? (P.title.text || s.labels.searchedName).trim() : '', lettering: title },
    { text: P.subtitle.show ? P.subtitle.text.trim() : '', lettering: subtitle },
  ];
  const { align } = P.title;
  const headingX = align === 'left' ? map.x : align === 'right' ? map.x + map.width : poster.x + poster.width / 2;
  drawHeadings(ctx, headings, headingX, align, (poster.y + (map.y - borderReach)) / 2, pt(P.title.offset));

  const dateText = P.date.text || currentMonthYear();
  const room = map.width - (P.date.show ? inkExtent(ctx, dateText, date).width + credits.size * 2 : 0);
  const creditLines = P.credits.show ? wrapCredit(ctx, P.credits.text || DEFAULT_ATTRIBUTION, credits, room) : [];
  const posterBottom = poster.y + poster.height;
  if (P.date.show) drawFootLines(ctx, [dateText], date, 'right', footTop(P.date.offset), posterBottom, map);
  drawFootLines(ctx, creditLines, credits, 'left', footTop(P.credits.offset), posterBottom, map);
  ctx.restore();
}
