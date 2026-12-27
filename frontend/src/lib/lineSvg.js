// @ts-check

import { PLANNED_TINT } from './lineColours.js';
import { escapeMarkup } from './markup.js';
import { discsOn } from './shareDiscs.js';
import { scaledLines } from './shareLayout.js';

/** @typedef {import('./routeSection.js').Point} Point */
/** @typedef {import('./lookBack.js').Part} Part */
/** @typedef {{ width: number, height: number }} Size */

const LINE_WIDTH = 6;
// Of the ground round each line and tile, so that they stay apart where they meet.
const CASING = 3;
const GROUND = '#ffffff';
const DASH = '17 14';
// What is only planned: round dots, in pairs where the colour comes a second time.
const DOTS = '1 12';
const PAIRS = '1 12 1 24';
const TILE_HALF = 15;
const TILE_FONT_PX = 17;
// Below the middle, as capitals and digits have no tail.
const TILE_TEXT_DOWN = 6;

const rounded = (/** @type {number} */ value) => Math.round(value * 10) / 10;

/** A line of a thousand points has many that fall together at this size. @param {Point[]} points */
function pathOf(points) {
  /** @type {string[]} */
  const places = [];
  for (const { x, y } of points) {
    const place = `${rounded(x)} ${rounded(y)}`;
    if (place !== places.at(-1)) places.push(place);
  }
  return `M${places.join('L')}`;
}

/** @param {{ dashed: boolean, isPlanned: boolean }} line */
function dashOf({ dashed, isPlanned }) {
  if (isPlanned) return dashed ? PAIRS : DOTS;
  return dashed ? DASH : 'none';
}

/** @param {{ parts: Point[][], colour: string, dashed: boolean, isPlanned: boolean }} line */
function lineMarkup({ parts, ...line }) {
  const path = parts.map(pathOf).join('');
  const tint = `<path d="${path}" stroke="${line.colour}" stroke-width="${LINE_WIDTH}" stroke-opacity="${PLANNED_TINT}"/>`;
  return [
    `<path d="${path}" stroke="${GROUND}" stroke-width="${LINE_WIDTH + 2 * CASING}"/>`,
    ...(line.isPlanned ? [tint] : []),
    `<path d="${path}" stroke="${line.colour}" stroke-width="${LINE_WIDTH}" stroke-dasharray="${dashOf(line)}"/>`,
  ].join('');
}

/** @param {{ line: { number: number, colour: string, isPlanned: boolean }, centre: Point }} tile a square, as on the map of the app */
function tileMarkup({ line: { number, colour, isPlanned }, centre }) {
  const [x, y] = [rounded(centre.x), rounded(centre.y)];
  const [ground, text] = isPlanned ? [GROUND, colour] : [colour, GROUND];
  const square = (/** @type {number} */ half) =>
    `<rect x="${rounded(x - half)}" y="${rounded(y - half)}" width="${2 * half}" height="${2 * half}"`;
  return [
    `${square(TILE_HALF + CASING)} fill="${GROUND}"/>`,
    `${square(TILE_HALF)} fill="${ground}" stroke="${colour}" stroke-width="${CASING}"/>`,
    `<text x="${x}" y="${rounded(y + TILE_TEXT_DOWN)}" fill="${text}">${number}</text>`,
  ].join('');
}

/**
 * The lines of these parts on plain ground, as an SVG element of its own: solid where ridden, dotted
 * where planned, with their numbers if there are several and each has room.
 *
 * @param {Part[]} parts
 * @param {Size & { label: string }} picture `label` for whoever cannot see it
 * @returns {string} '' without a line
 */
export function lineSvg(parts, { width, height, label }) {
  const lines = parts
    .filter((part) => part.lines.length > 0)
    .map(({ lines: points, colour, dashed, number, kind }) => ({
      parts: points,
      colour,
      dashed,
      number,
      isPlanned: kind === 'planned',
    }));
  if (lines.length === 0) return '';
  // As a picture it is XML, which holds no control characters.
  const readable = escapeMarkup(label.replace(/\p{Cc}/gu, ''));
  const drawn = scaledLines({ lines, map: { x: 0, y: 0, width, height } });
  const tiles = drawn.length > 1 ? discsOn({ lines: drawn, side: 2 * (TILE_HALF + CASING) }) : [];
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${readable}">`,
    '<g fill="none" stroke-linecap="round" stroke-linejoin="round">',
    ...drawn.map(lineMarkup),
    '</g>',
    `<g font-family="system-ui, sans-serif" font-size="${TILE_FONT_PX}" font-weight="700" text-anchor="middle">`,
    ...tiles.map(tileMarkup),
    '</g></svg>',
  ].join('');
}
