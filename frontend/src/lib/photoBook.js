// @ts-check

import { photoKey } from './collectionView.js';
import { riddenParts } from './lookBack.js';

/** @typedef {import('./lookBack.js').LookBack} LookBack */
/** @typedef {import('./lookBack.js').Part} Part */
/** @typedef {import('./lookBack.js').Photo} Photo */
/** @typedef {{ kind: 'cover' | 'day' | 'photos', part?: Part, photos: Photo[] }} BookPage `photos` that belong to the day before them have a page of their own */

// With more lines of text there is no room on A4 for photos below the map.
const MOST_LINES_BESIDE_PHOTOS = 6;
const LETTERS_OF_LINE = 85;

/** As it breaks on paper; without a text it is one, which is room enough to spare. @param {string} text */
const linesOf = (text) =>
  text
    .split('\n')
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / LETTERS_OF_LINE)), 0);

/** @param {Part} part @returns {BookPage[]} */
function pagesOfPart(part) {
  const { text, pictures } = part;
  const isShort = linesOf(text.text) + linesOf(text.quote) <= MOST_LINES_BESIDE_PHOTOS;
  if (isShort || pictures.length === 0) return [{ kind: 'day', part, photos: pictures }];
  return [
    { kind: 'day', part, photos: [] },
    { kind: 'photos', part, photos: pictures },
  ];
}

/**
 * The pages of a photo book: what is only planned is in none, a day of rest only with what is written of it.
 *
 * @param {LookBack} lookBack
 * @returns {BookPage[]}
 */
export function bookPages(lookBack) {
  if (riddenParts(lookBack).length === 0) return [];
  const parts = lookBack.parts.filter(
    ({ kind, text }) => kind === 'ridden' || (kind === 'rest' && text.text),
  );
  return [
    { kind: 'cover', photos: lookBack.cover ? [lookBack.cover] : [] },
    ...parts.flatMap(pagesOfPart),
  ];
}

/** Each photo the book needs, once. @param {BookPage[]} pages */
export const photosOfBook = (pages) => [
  ...new Map(
    pages.flatMap(({ photos }) => photos).map((photo) => [photoKey(photo), photo]),
  ).values(),
];

/** In rows of at most two, a single one first. @param {Photo[]} photos at most four */
export function photoRows(photos) {
  const first = photos.length % 2 === 0 ? 2 : 1;
  return [photos.slice(0, first), photos.slice(first)].filter((row) => row.length > 0);
}
