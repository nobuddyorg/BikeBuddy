// @ts-check

import { holds, indicesOf, joined, scatteredIndices, SPELLINGS } from './searchText.js';

// Whether one entry of a list has what the rider looks for, where, and what of it to mark.

/** @typedef {import('./searchText.js').Folded} Folded */
/** @typedef {import('./searchDates.js').Day} Day */
/** @typedef {import('./searchDates.js').DayTest} DayTest */
/** @typedef {{ text: string, folded: Folded }} Searched a text with what it is compared by */
/** @typedef {{ name: Searched, places: Searched[], description: Searched, days: Day[] }} Entry of any list, as it is looked through */
/** @typedef {{ word: Folded, isSaidOf: DayTest }} Wanted */
/** @typedef {{ text: string, indices: number[] }} Marked `indices` of the letters to mark */
/** @typedef {{ name: Marked, place: Marked, excerpt: Marked, isDated: boolean }} Explained why it is among the results; `place` and `excerpt` are empty unless words were found there */

// Where the words are found; the farther down, the later in the results.
const EXACT_NAME = 9;
const START_OF_NAME = 8;
const START_OF_WORD = 7;
const WITHIN_NAME = 6;
const EVERY_WORD_IN_NAME = 5;
const IN_PLACES = 4;
const ON_DATE = 3;
const IN_DESCRIPTION = 2;
/** What does not fit. */
export const NO_RANK = 0;

const EXCERPT_BEFORE = 30;
const EXCERPT_AFTER = 60;
const ELLIPSIS = '…';
/** @type {Marked} */
const NOTHING = { text: '', indices: [] };

const wordsOf = (/** @type {Wanted[]} */ wanted) => wanted.map(({ word }) => word);

/** Each word may be found elsewhere, as "Alps June" in a name and a date. @param {Entry} entry @param {Wanted[]} wanted */
function look(entry, wanted) {
  const without = (/** @type {Wanted[]} */ some, /** @type {Searched[]} */ texts) =>
    some.filter(({ word }) => !texts.some(({ folded }) => holds(folded, word)));
  // One day has to be all that is said, or "3 May" finds a trip that ends on 3 June.
  const areOnOneDay = (/** @type {Wanted[]} */ some) =>
    some.length === 0 || entry.days.some((day) => some.every(({ isSaidOf }) => isSaidOf(day)));

  const notInName = without(wanted, [entry.name]);
  const elsewhere = without(notInName, entry.places);
  const isDated = areOnOneDay(elsewhere);
  const notWritten = isDated ? [] : without(elsewhere, [entry.description]);
  return { notInName, elsewhere, isDated, notWritten, fits: areOnOneDay(notWritten) };
}

/** @param {Folded} name @param {Folded} run all of the words */
function rankInName(name, run) {
  const spelling = SPELLINGS.find((one) => name[one].includes(run[one]));
  if (!spelling) return EVERY_WORD_IN_NAME;
  if (name[spelling] === run[spelling]) return EXACT_NAME;
  if (name[spelling].startsWith(run[spelling])) return START_OF_NAME;
  return name[spelling].includes(` ${run[spelling]}`) ? START_OF_WORD : WITHIN_NAME;
}

/** How well an entry fits, or NO_RANK. @param {Entry} entry @param {Wanted[]} wanted */
export function rankOf(entry, wanted) {
  const { notInName, elsewhere, isDated, fits } = look(entry, wanted);
  if (!fits) return NO_RANK;
  if (notInName.length === 0) {
    return rankInName(entry.name.folded, joined(wordsOf(wanted)));
  }
  if (elsewhere.length === 0) return IN_PLACES;
  return isDated ? ON_DATE : IN_DESCRIPTION;
}

/** The words as one run, or else each of them that is there. @param {string} text @param {Wanted[]} wanted @returns {Marked} */
function marked(text, wanted) {
  const words = wordsOf(wanted);
  const run = indicesOf(text, joined(words));
  return {
    text,
    indices: run.length > 0 ? run : words.flatMap((word) => indicesOf(text, word)),
  };
}

/** The part of a description around the first of the words. @param {string} description @param {Wanted[]} wanted @returns {Marked} */
function excerptOf(description, wanted) {
  const { indices } = marked(description, wanted);
  const first = Math.min(...indices);
  const from = Math.max(0, first - EXCERPT_BEFORE);
  const to = first + EXCERPT_AFTER;
  const prefix = from > 0 ? ELLIPSIS : '';
  const suffix = to < description.length ? ELLIPSIS : '';
  return {
    text: prefix + description.slice(from, to) + suffix,
    indices: indices.filter((index) => index < to).map((index) => prefix.length + index - from),
  };
}

/** One that has all of the words, or else the first for each of them. @param {Entry} entry @param {Wanted[]} wanted */
function placesOf({ places }, wanted) {
  if (wanted.length === 0) return [];
  const whole = places.find(({ folded }) => wanted.every(({ word }) => holds(folded, word)));
  const forEach = wanted.flatMap(
    ({ word }) => places.find(({ folded }) => holds(folded, word)) ?? [],
  );
  return [...new Set((whole ? [whole] : forEach).map(({ text }) => text))];
}

/** Of an entry that fits. @param {Entry} entry @param {Wanted[]} wanted @returns {Explained} */
export function explain(entry, wanted) {
  const { notInName, elsewhere, isDated, notWritten } = look(entry, wanted);
  return {
    name: marked(entry.name.text, wanted),
    place: marked(placesOf(entry, notInName).join(', '), notInName),
    excerpt: isDated ? NOTHING : excerptOf(entry.description.text, elsewhere),
    isDated: (isDated ? elsewhere : notWritten).length > 0,
  };
}

// Two letters in any order are in nearly every name.
const FEWEST_SCATTERED = 3;

/** For a slip of the pen: the name has all letters in this order, though not together. @param {Entry} entry @param {Wanted[]} wanted */
const scatteredName = ({ name: { text } }, wanted) => ({
  text,
  indices: scatteredIndices(text, joined(wordsOf(wanted))),
});

/** @param {Entry} entry @param {Wanted[]} wanted */
export const isScattered = (entry, wanted) =>
  scatteredName(entry, wanted).indices.length >= FEWEST_SCATTERED;

/** Of an entry that `isScattered`. @param {Entry} entry @param {Wanted[]} wanted @returns {Explained} */
export const explainScattered = (entry, wanted) => ({
  name: scatteredName(entry, wanted),
  place: NOTHING,
  excerpt: NOTHING,
  isDated: false,
});
