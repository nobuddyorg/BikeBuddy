// @ts-check

import { boxAround } from './linePicking.js';

/** @typedef {import('./routeSection.js').Point} Point */
/** @typedef {{ width: number, height: number }} Size */
/** @typedef {{ x: number, y: number, width: number, height: number }} Rectangle */
/** @typedef {Rectangle & { text: string, fontPx: number }} TextBox drawn from its top left corner */
/** @typedef {(text: string, fontPx: number) => number} Measure the width a text takes, in pixels */
/** @typedef {{ value: string, label: string }} Figure */

// Apps lay their own controls over the top and bottom of a story.
/** @type {Record<string, Size & { marginY: number }>} */
const FORMATS = {
  story: { width: 1080, height: 1920, marginY: 250 },
  post: { width: 1080, height: 1350, marginY: 60 },
  square: { width: 1080, height: 1080, marginY: 60 },
};
export const SHARE_FORMATS = Object.keys(FORMATS);

const MARGIN_X = 60;
const GAP = 30;
// Room for half the width of a line and for the discs on it.
const MAP_PADDING = 24;
const PHOTO_SHARE = 0.45;
const LINE_HEIGHT = 1.2;
const TITLE_PX = 64;
const MOST_TITLE_LINES = 2;
// Pixels for a radian: a ride round one yard fills the map, one that never left its place is a dot.
const MOST_SCALE = 1e9;
const VALUE_PX = 56;
const LABEL_PX = 28;
const CREDIT_PX = 26;
// As on the map itself; its licence asks for it, so no choice leaves it out.
const CREDIT = '© OpenStreetMap contributors';
// As a reader counts them: a flag or a family is one, of many characters.
const LETTERS = new Intl.Segmenter();

/** @param {string} text @param {(text: string) => boolean} fits */
function longestStart(text, fits) {
  const letters = Array.from(LETTERS.segment(text), ({ segment }) => segment);
  while (!fits(letters.join(''))) letters.pop();
  return letters.join('');
}

const cutShort = (/** @type {string} */ text, /** @type {(text: string) => boolean} */ fits) =>
  longestStart(text, (start) => fits(`${start}…`)).trimEnd() + '…';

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
  return wrap({ text, fits: (part) => measure(part, TITLE_PX) <= width, most: MOST_TITLE_LINES });
}

/** The size at which the widest of the texts still fits. */
function sharedFontPx(
  /** @type {{ texts: string[], fontPx: number, width: number, measure: Measure }} */ row,
) {
  const { texts, fontPx, width, measure } = row;
  const widest = Math.max(...texts.map((text) => measure(text, fontPx)));
  return Math.min(fontPx, Math.floor((fontPx * width) / widest));
}

/** One row, however many there are. @param {{ figures: Figure[], area: Rectangle, measure: Measure }} row */
function figureColumns({ figures, area, measure }) {
  const width = (area.width - GAP * (figures.length - 1)) / figures.length;
  const sizeOf = (/** @type {'value' | 'label'} */ part, /** @type {number} */ fontPx) =>
    sharedFontPx({ texts: figures.map((figure) => figure[part]), fontPx, width, measure });
  const valuePx = sizeOf('value', VALUE_PX);
  const labelPx = sizeOf('label', LABEL_PX);
  return figures.map(({ value, label }, index) => {
    const x = area.x + index * (width + GAP);
    return {
      value: { text: value, fontPx: valuePx, x, y: area.y, width, height: VALUE_PX * LINE_HEIGHT },
      label: {
        text: label,
        fontPx: labelPx,
        x,
        y: area.y + VALUE_PX * LINE_HEIGHT,
        width,
        height: LABEL_PX * LINE_HEIGHT,
      },
    };
  });
}

/** The middle of the photo, as large as fills the frame. @param {{ photo: Size, frame: Rectangle }} picture */
function photoCrop({ photo, frame }) {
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
    return { flat, box: boxAround(flat.flat(2)) };
  });
  return widthOf(eastwards) < widthOf(usual) ? eastwards : usual;
}

/**
 * All lines together as large as the map allows, in its middle.
 *
 * @template {{ parts: [number, number][][] }} L
 * @param {{ lines: L[], map: Rectangle }} drawing
 */
function scaledLines({ lines, map }) {
  const { flat, box } = narrowestPlane(lines);
  const scale = Math.min(
    (map.width - 2 * MAP_PADDING) / (box.maxX - box.minX),
    (map.height - 2 * MAP_PADDING) / (box.maxY - box.minY),
    MOST_SCALE,
  );
  const left = map.x + map.width / 2 - (scale * (box.minX + box.maxX)) / 2;
  const top = map.y + map.height / 2 - (scale * (box.minY + box.maxY)) / 2;
  return lines.map((line, index) => ({
    ...line,
    parts: flat[index].map((part) =>
      part.map(({ x, y }) => ({ x: left + scale * x, y: top + scale * y })),
    ),
  }));
}

/**
 * One above the other, with a gap only between those that are there.
 *
 * @param {{ heights: number[], top: number, width: number }} stack
 * @returns {Rectangle[]}
 */
function stacked({ heights, top, width }) {
  let next = top;
  return heights.map((height) => {
    const y = next;
    if (height > 0) next += height + GAP;
    return { x: MARGIN_X, y, width, height };
  });
}

/**
 * Where everything stands on a picture to share: title, photo, map, credit and figures, from top to
 * bottom. The map takes what the others leave.
 *
 * @template {{ parts: [number, number][][] }} L
 * @param {{ format: string, lines: L[], photo?: Size, title: string, figures: Figure[], measure: Measure }} picture
 *   `lines` as hideHome answers them; `measure` asks the canvas with the font the texts get
 */
export function shareLayout({ format, lines, photo, title, figures, measure }) {
  const { width, height, marginY } = FORMATS[format];
  const innerWidth = width - 2 * MARGIN_X;
  const heading = titleLines({ title, width: innerWidth, measure });
  const titleLinePx = TITLE_PX * LINE_HEIGHT;
  const titleHeight = heading.length * titleLinePx;
  const creditHeight = CREDIT_PX * LINE_HEIGHT;
  const figuresHeight = figures.length > 0 ? (VALUE_PX + LABEL_PX) * LINE_HEIGHT : 0;
  const optional = [heading.length > 0, Boolean(photo), figures.length > 0].filter(Boolean);
  const free =
    height -
    2 * marginY -
    (titleHeight + creditHeight + figuresHeight) -
    GAP * (1 + optional.length);
  const photoHeight = photo ? PHOTO_SHARE * free : 0;
  const [titleArea, frame, map, creditArea, figuresArea] = stacked({
    heights: [titleHeight, photoHeight, free - photoHeight, creditHeight, figuresHeight],
    top: marginY,
    width: innerWidth,
  });
  return {
    width,
    height,
    title: heading.map((text, index) => ({
      ...titleArea,
      text,
      fontPx: TITLE_PX,
      y: titleArea.y + index * titleLinePx,
      height: titleLinePx,
    })),
    ...(photo && { photo: { ...frame, crop: photoCrop({ photo, frame }) } }),
    map,
    lines: scaledLines({ lines, map }),
    credit: { ...creditArea, text: CREDIT, fontPx: CREDIT_PX },
    figures: figureColumns({ figures, area: figuresArea, measure }),
  };
}
