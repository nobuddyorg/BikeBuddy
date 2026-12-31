// @ts-check

import { boxAround } from './linePicking.js';
import { hideHome } from './hideHome.js';
import { graticuleLines } from './shareGraticule.js';

/** @typedef {import('./routeSection.js').Point} Point */
/** @typedef {{ width: number, height: number }} Size */
/** @typedef {{ x: number, y: number, width: number, height: number }} Rectangle */
/** @typedef {'title' | 'text'} Face the bold face of titles and figures, or the plain one */
/** @typedef {{ face: Face, fontPx: number }} Font */
/** @typedef {Rectangle & Font & { text: string }} TextBox one line, in the middle of its height */
/** @typedef {(text: string, font: Font) => number} Measure the width a text takes, in pixels */
/** @typedef {{ value: string, label: string }} Figure */

const FULL_WIDTH = 1080;
// Apps lay their own controls over the top and bottom of a story; a photo may lie under them.
/** @type {Record<string, Size & { marginY: number }>} */
const FORMATS = {
  story: { width: FULL_WIDTH, height: 1920, marginY: 250 },
  post: { width: FULL_WIDTH, height: 1350, marginY: 60 },
  square: { width: FULL_WIDTH, height: 1080, marginY: 60 },
};
export const SHARE_FORMATS = Object.keys(FORMATS);

const MARGIN_X = 60;
const GAP = 30;
// Between what belongs together.
const SMALL_GAP = 8;
// Room for half the width of a line and for a disc on it.
const MAP_PADDING = 32;
const PHOTO_SHARE = 0.5;
const LINE_HEIGHT = 1.2;
const TITLE_PX = 64;
const MOST_TITLE_LINES = 2;
const DATE_PX = 32;
const VALUE_PX = 56;
const LABEL_PX = 28;
const MOST_COLUMN_GAP = 72;
const FOOTER_PX = 26;
const BRAND = 'BikeBuddy';
// Pixels for a radian: a ride round one yard fills the map, one that never left its place is a dot.
const MOST_SCALE = 1e9;
// As on the map itself; its licence asks for it, so no choice leaves it out.
const CREDIT = '© OpenStreetMap contributors';
// As a reader counts them: a flag or a family is one, of many characters.
const LETTERS = new Intl.Segmenter();

/** @param {string} text @param {(text: string) => boolean} fits */
function longestStart(text, fits) {
  const letters = Array.from(LETTERS.segment(text), ({ segment }) => segment);
  const starts = letters.map((_, cut) => letters.slice(0, letters.length - cut).join(''));
  return starts.find(fits) ?? '';
}

/** With an ellipsis, as long as fits. */
export const cutShort = (
  /** @type {string} */ text,
  /** @type {(text: string) => boolean} */ fits,
) => longestStart(text, (start) => fits(`${start}…`)).trimEnd() + '…';

/** Broken between words, inside one only if it is longer than a line, and cut short after the last line. */
function wrap(
  /** @type {{ text: string, fits: (text: string) => boolean, most: number }} */ words,
) {
  const { text, fits, most } = words;
  if (fits(text)) return [text];
  if (most === 1) return [cutShort(text, fits)];
  const { length } = longestStart(text, fits);
  const lastSpace = text.lastIndexOf(' ', length);
  const end = lastSpace === -1 ? length : lastSpace;
  return [text.slice(0, end), ...wrap({ text: text.slice(end).trimStart(), fits, most: most - 1 })];
}

/** @param {{ title: string, width: number, measure: Measure }} heading */
function titleLines({ title, width, measure }) {
  const text = title.trim().replace(/\s+/g, ' ');
  if (text === '') return [];
  return wrap({
    text,
    fits: (part) => measure(part, { face: 'title', fontPx: TITLE_PX }) <= width,
    most: MOST_TITLE_LINES,
  });
}

/** @param {{ figure: Figure, scale: number, measure: Measure }} column */
function columnTexts({ figure, scale, measure }) {
  const sized = (/** @type {string} */ text, /** @type {Font} */ { face, fontPx }) => {
    const font = { face, fontPx: Math.floor(scale * fontPx) };
    return { text, ...font, width: measure(text, font) };
  };
  return {
    value: sized(figure.value, { face: 'title', fontPx: VALUE_PX }),
    label: sized(figure.label, { face: 'text', fontPx: LABEL_PX }),
  };
}

/** One row, however many there are: each as wide as it is, and all smaller if they are too wide. */
function figureColumns(
  /** @type {{ figures: Figure[], area: Rectangle, measure: Measure }} */ {
    figures,
    area,
    measure,
  },
) {
  const columnsAt = (/** @type {number} */ scale) =>
    figures.map((figure) => columnTexts({ figure, scale, measure }));
  const widthAt = (/** @type {ReturnType<typeof columnsAt>} */ columns) =>
    columns.reduce((sum, { value, label }) => sum + Math.max(value.width, label.width), 0);
  const room = area.width - GAP * (figures.length - 1);
  const columns = columnsAt(Math.min(1, room / widthAt(columnsAt(1))));
  const gap = Math.min(MOST_COLUMN_GAP, (area.width - widthAt(columns)) / (figures.length - 1));
  let nextX = area.x;
  return columns.map(({ value, label }) => {
    const x = nextX;
    nextX += Math.max(value.width, label.width) + gap;
    const labelY = area.y + VALUE_PX * LINE_HEIGHT;
    return {
      value: { ...value, x, y: area.y, height: VALUE_PX * LINE_HEIGHT },
      label: { ...label, x, y: labelY, height: LABEL_PX * LINE_HEIGHT },
    };
  });
}

/** The middle of the photo, as large as fills the frame. @param {{ photo: Size, frame: Rectangle }} picture */
export function photoCrop({ photo, frame }) {
  const scale = Math.max(frame.width / photo.width, frame.height / photo.height);
  const width = frame.width / scale;
  const height = frame.height / scale;
  return { x: (photo.width - width) / 2, y: (photo.height - height) / 2, width, height };
}

// Mercator, so that the lines have the shape they have on the map.
/** @returns {Point} */
const toPlane = (/** @type {[number, number]} */ [lat, lon]) => ({
  x: (lon * Math.PI) / 180,
  y: -Math.asinh(Math.tan((lat * Math.PI) / 180)),
});

const widthOf = (/** @type {{ box: import('./linePicking.js').Box }} */ { box }) =>
  box.maxX - box.minX;

/** Counted eastwards all round if that is narrower: a ride over the date line stays in one piece. */
function narrowestPlane(/** @type {{ parts: [number, number][][] }[]} */ lines) {
  const [usual, eastwards] = [0, 360].map((turn) => {
    const flat = lines.map(({ parts }) =>
      parts.map((part) => part.map(([lat, lon]) => toPlane([lat, lon < 0 ? lon + turn : lon]))),
    );
    return { turn, flat, box: boxAround(flat.flat(2)) };
  });
  return widthOf(eastwards) < widthOf(usual) ? eastwards : usual;
}

/**
 * How the lines' plane lands on the map: the turn of its longitudes, how many pixels a radian takes
 * there, and where the plane's zero lies. Everything on the map's ground hangs on this one.
 *
 * @param {{ lines: { parts: [number, number][][] }[], map: Rectangle }} drawing
 * @returns {{ turn: number, scale: number, left: number, top: number }}
 */
export function mapTransform({ lines, map }) {
  const { turn, box } = narrowestPlane(lines);
  const scale = Math.min(
    (map.width - 2 * MAP_PADDING) / (box.maxX - box.minX),
    (map.height - 2 * MAP_PADDING) / (box.maxY - box.minY),
    MOST_SCALE,
  );
  const left = map.x + map.width / 2 - (scale * (box.minX + box.maxX)) / 2;
  const top = map.y + map.height / 2 - (scale * (box.minY + box.maxY)) / 2;
  return { turn, scale, left, top };
}

/**
 * All lines together as large as the map allows, in its middle.
 *
 * @template {{ parts: [number, number][][] }} L
 * @param {{ lines: L[], map: Rectangle }} drawing
 */
export function scaledLines({ lines, map }) {
  const { flat } = narrowestPlane(lines);
  const { scale, left, top } = mapTransform({ lines, map });
  return lines.map((line, index) => ({
    ...line,
    parts: flat[index].map((part) =>
      part.map(({ x, y }) => ({ x: left + scale * x, y: top + scale * y })),
    ),
  }));
}

/**
 * One above the other, from the lowest up, each with its gap to the one below it. What has no height
 * takes no place.
 *
 * @template {string} K
 * @param {{ blocks: { name: K, height: number, gap: number }[], bottom: number }} stack
 */
function stackedUp({ blocks, bottom }) {
  let y = bottom;
  const areas = blocks.map(({ name, height, gap }) => {
    if (height > 0) y -= height + gap;
    return [name, { x: MARGIN_X, y, width: FULL_WIDTH - 2 * MARGIN_X, height }];
  });
  return /** @type {Record<K, Rectangle>} */ (Object.fromEntries(areas));
}

/** @param {{ area: Rectangle, measure: Measure }} footer */
function footerTexts({ area, measure }) {
  /** @type {Font} */
  const font = { face: 'text', fontPx: FOOTER_PX };
  const width = measure(CREDIT, font);
  return {
    brand: { ...area, ...font, text: BRAND, width: measure(BRAND, font) },
    credit: { ...area, ...font, text: CREDIT, x: area.x + area.width - width, width },
  };
}

/**
 * Where everything stands on a picture to share, from top to bottom: photo up to the edges, map,
 * title, date, figures and credit. Photo and map share what the texts leave.
 *
 * @template {{ parts: [number, number][][] }} L
 * @param {{
 *   format: string, lines: L[], behind?: import('./hideHome.js').Line[], photo?: Size,
 *   title: string, date: string, figures: Figure[], measure: Measure,
 *   homes?: import('./hideHome.js').Place[], circle?: { radiusKm: number, shift: number },
 * }} picture `lines` as hideHome answers them, `date` empty for none; `measure` asks the canvas
 */
export function shareLayout({
  format,
  lines,
  behind = [],
  photo,
  title,
  date,
  figures,
  measure,
  homes = [],
  circle,
}) {
  const { width, height, marginY } = FORMATS[format];
  const heading = titleLines({ title, width: width - 2 * MARGIN_X, measure });
  const titleLinePx = TITLE_PX * LINE_HEIGHT;
  const areas = stackedUp({
    bottom: height - marginY,
    blocks: [
      { name: 'footer', height: FOOTER_PX * LINE_HEIGHT, gap: 0 },
      {
        name: 'figures',
        height: figures.length > 0 ? (VALUE_PX + LABEL_PX) * LINE_HEIGHT : 0,
        gap: GAP,
      },
      { name: 'date', height: date === '' ? 0 : DATE_PX * LINE_HEIGHT, gap: GAP },
      { name: 'title', height: heading.length * titleLinePx, gap: date === '' ? GAP : SMALL_GAP },
    ],
  });
  const bottom = areas.title.y - GAP;
  const frame = { x: 0, y: 0, width, height: PHOTO_SHARE * bottom };
  const top = photo ? frame.height : marginY;
  const map = { x: MARGIN_X, y: top, width: width - 2 * MARGIN_X, height: bottom - top };
  const transform = mapTransform({ lines, map });
  // Whatever the ground carries hides with the lines: round a hidden home nothing is drawn at all.
  const withoutHomes = (/** @type {import('./hideHome.js').Line[]} */ ground) =>
    circle === undefined ? ground : hideHome({ lines: ground, homes, ...circle }).lines;
  const placed = (/** @type {import('./hideHome.js').Line[]} */ ground) =>
    withoutHomes(ground).map(({ parts, ...rest }) => ({
      ...rest,
      parts: parts.map((part) =>
        part.map(([lat, lon]) => {
          const { x, y } = toPlane([lat, lon < 0 ? lon + transform.turn : lon]);
          return {
            x: transform.left + transform.scale * x,
            y: transform.top + transform.scale * y,
          };
        }),
      ),
    }));
  /** @type {Font} */
  const dateFont = { face: 'text', fontPx: DATE_PX };
  return {
    width,
    height,
    ...(photo && { photo: { ...frame, crop: photoCrop({ photo, frame }) } }),
    map,
    transform,
    lines: scaledLines({ lines, map }),
    behind: placed(behind),
    grid: placed(graticuleLines({ map, transform })),
    title: heading.map((text, index) => ({
      ...areas.title,
      text,
      face: /** @type {const} */ ('title'),
      fontPx: TITLE_PX,
      y: areas.title.y + index * titleLinePx,
      height: titleLinePx,
    })),
    date: date === '' ? [] : [{ ...areas.date, ...dateFont, text: date }],
    figures: figureColumns({ figures, area: areas.figures, measure }),
    ...footerTexts({ area: areas.footer, measure }),
  };
}
