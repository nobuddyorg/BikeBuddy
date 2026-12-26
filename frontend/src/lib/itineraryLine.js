// @ts-check

import { foldText } from './foldText.js';
import { ARROW, DASH, splitPlaces } from './itineraryPlaces.js';
import { trimMarks, trimMarksAtEnd } from './trimMarks.js';
import { AT, DAY, REST, TO_DAY } from './itineraryWords.js';

/** @typedef {{ places: string[], isRest: boolean, km: number, remarks: string[] }} Route
 *   `km` is 0 where none are written; `remarks` is what belongs to no place */
/** @typedef {{ first: number, last: number, isNumberOnly: boolean, head: string, note: string, behind: string }} DayHead
 *   `note` as in "Day 1 (Friday)", or in "Day 1/5": the first of five, or the first and the fifth */

// What the search for places takes.
const MAX_PLACE_LENGTH = 200;

const DAY_NUMBERS = `(?:${DAY}) ?(\\d{1,2})(?!\\d)(?: ?(?:-|–|${TO_DAY}) ?(\\d{1,2})(?!\\d))?`;
const NUMBERED_DAY = `(\\d{1,2})(?:\\.?º|\\.|er|e|st|nd|rd|th)? ?(?:${DAY})(?![a-z])`;
const DAY_HEAD = new RegExp(`^(?:${DAY_NUMBERS}|${NUMBERED_DAY}|(\\d{1,2})[.):](?= ))`);
const NOTE = /^ ?(?:\(([^()]*)\)|(\/ ?\d{1,2})(?!\d))/;
const IN_BRACKETS = /^\(([^()]*)\)$/;
const MARKS = /^[\s:.)|,–—-]+/;
// Also an emoji between a day and its route.
const BEFORE_ROUTE = /^[^\p{L}\p{N}(]+/u;

const REST_HEAD = new RegExp(`^(?:${REST})(?=$|[ .:(–—-])`);
const REST_PLACE = new RegExp(`(?:^|\\()(?:${REST})\\)?$`);
const AT_WORD = new RegExp(`^(?:${AT}) `);

const KILOMETRES = /(?<!\d|\d[.,])(\d[.,]\d{3}|\d{1,4}(?:[.,]\d{1,2})?) ?km(?![a-z])/i;
const THOUSANDS = /[.,](?=\d{3})/;
const ABOUT = /(?<!\p{L})(?:ca\.?|circa|etwa|about|approx\.?|rund|env\.?)$/iu;
const MARKS_BEFORE_DISTANCE = ' ([~≈,:|-–—';
const OPEN_BRACKET = /[([][^()[\]]*$/;
export const QUOTES = ' "\'“”„«»‚‘’‹›';
const MARKS_AROUND = `${QUOTES}|,;`;

/** Where a day begins, and what stands behind it. @param {string} line @returns {DayHead | undefined} */
export function dayHead(line) {
  const found = DAY_HEAD.exec(foldText(line));
  if (!found) return undefined;
  const [{ length }, day, lastDay, numberedDay, number] = found;
  const first = Number(day ?? numberedDay ?? number);
  const behind = line.slice(length);
  const [noted = '', inBrackets, lastOrAll] = NOTE.exec(behind) ?? [];
  return {
    first,
    last: Number(lastDay ?? first),
    isNumberOnly: number !== undefined,
    head: line.slice(0, length),
    note: inBrackets ?? lastOrAll ?? '',
    behind: behind.slice(noted.length).replace(BEFORE_ROUTE, ''),
  };
}

const hasText = (/** @type {string} */ text) => /[\p{L}\d]/u.test(text);
const isName = (/** @type {string} */ text) =>
  /\p{L}/u.test(text) && text.length <= MAX_PLACE_LENGTH;

const withoutAbout = (/** @type {string} */ text) =>
  trimMarksAtEnd(
    trimMarksAtEnd(text, MARKS_BEFORE_DISTANCE).replace(ABOUT, ''),
    MARKS_BEFORE_DISTANCE,
  );

/** "Colmar, FR (about 188 km, 4 h)" in its parts. @param {string} piece */
function withoutDistance(piece) {
  const found = KILOMETRES.exec(piece);
  if (!found) return { name: piece, km: 0, remarks: [] };
  const before = withoutAbout(piece.slice(0, found.index));
  const name = before.replace(OPEN_BRACKET, '');
  const isOnlyDistance =
    !hasText(before.slice(name.length)) && !hasText(piece.slice(found.index + found[0].length));
  return {
    name,
    km: Number(found[1].replace(THOUSANDS, '').replace(',', '.')),
    remarks: isOnlyDistance ? [] : [piece.slice(name.length).replace(MARKS, '')],
  };
}

/** @param {string} piece what stands between two arrows @returns {Route} */
function readPlace(piece) {
  const { name, km, remarks } = withoutDistance(piece);
  const rest = REST_PLACE.exec(foldText(name));
  const place = trimMarksAtEnd(
    trimMarks(name.slice(0, rest?.index), MARKS_AROUND),
    `${MARKS_AROUND}.`,
  );
  if (isName(place)) return { places: [place], isRest: rest !== null, km, remarks };
  return { places: [], isRest: rest !== null, km, remarks: [place, ...remarks].filter(hasText) };
}

/** "Rest in Colmar". @param {string} text @returns {Route | undefined} */
function readRest(text) {
  const rest = REST_HEAD.exec(foldText(text));
  if (!rest || ARROW.test(text)) return undefined;
  const behind = text.slice(rest[0].length).replace(MARKS, '').replace(IN_BRACKETS, '$1');
  const at = AT_WORD.exec(foldText(behind));
  const [place, ...others] = behind.slice(at?.[0].length).split(DASH);
  const read = readPlace(place);
  return { ...read, isRest: true, remarks: [...read.remarks, ...others] };
}

/** The places a line names, in the order of the ride. @param {string} text @returns {Route} */
export function readRoute(text) {
  const rest = readRest(text);
  if (rest) return rest;
  const read = splitPlaces(text).map(readPlace);
  const places = read.flatMap((piece) => piece.places);
  return {
    places,
    isRest: places.length < 2 && read.some(({ isRest }) => isRest),
    km: read.reduce((sum, { km }) => sum + km, 0),
    remarks: read.flatMap(({ remarks }) => remarks),
  };
}
