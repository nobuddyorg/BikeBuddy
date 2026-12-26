// @ts-check

// How the search compares texts: without case and accents, with punctuation as a space, and with "oe" for
// "ö" as well as "o".

/** @typedef {{ long: string, short: string }} Folded `long` writes "ö" as "oe", `short` as "o" */

/** What Unicode does not take apart, or a rider writes as two letters. @type {Map<string, string>} */
const WRITTEN_OUT = new Map([
  ['ä', 'ae'],
  ['ö', 'oe'],
  ['ü', 'ue'],
  ['æ', 'ae'],
  ['œ', 'oe'],
  ['ø', 'oe'],
  ['ß', 'ss'],
  ['ł', 'l'],
  ['đ', 'd'],
]);
const SEPARATOR = /[\p{P}\s]/u;
const ACCENTS = /\p{M}/gu;

/** @param {string} unit a UTF-16 unit @returns {Folded} */
function foldUnit(unit) {
  const small = unit.toLowerCase();
  if (SEPARATOR.test(small)) return { long: ' ', short: ' ' };
  const long = WRITTEN_OUT.get(small);
  if (long) return { long, short: long[0] };
  const plain = small.normalize('NFD').replace(ACCENTS, '');
  return { long: plain, short: plain };
}

/** One for each UTF-16 unit, so that a position leads back to the original. @param {string} text */
const unitsOf = (text) => text.split('').map(foldUnit);

// Most letters of thousands of names are folded already.
const UNFOLDED = /[^a-z0-9 ]/g;

/** @param {string} text @returns {Folded} */
export const fold = (text) => ({
  long: text.replace(UNFOLDED, (unit) => foldUnit(unit).long),
  short: text.replace(UNFOLDED, (unit) => foldUnit(unit).short),
});

/** The words of a text, as they are looked for in others. @param {string} text @returns {Folded[]} */
export const foldedWords = (text) =>
  text
    .split(SEPARATOR)
    .map(fold)
    .filter(({ long }) => long !== '');

/** Several words as one run. @param {Folded[]} words @returns {Folded} */
export const joined = (words) => ({
  long: words.map(({ long }) => long).join(' '),
  short: words.map(({ short }) => short).join(' '),
});

/** @type {(keyof Folded)[]} */
export const SPELLINGS = ['long', 'short'];

/** @param {Folded} text @param {Folded} word */
export const holds = (text, word) =>
  SPELLINGS.some((spelling) => text[spelling].includes(word[spelling]));

/** @param {Folded} text @param {Folded} start */
export const startsWith = (text, start) =>
  SPELLINGS.some((spelling) => text[spelling].startsWith(start[spelling]));

/**
 * Where a word stands in a text, as positions in the original; none where it does not.
 *
 * @param {string} text @param {Folded} word @returns {number[]}
 */
export function indicesOf(text, word) {
  const folded = fold(text);
  const spelling = SPELLINGS.find((one) => folded[one].includes(word[one]));
  if (!spelling) return [];
  const from = folded[spelling].indexOf(word[spelling]);
  const to = from + word[spelling].length;
  let position = 0;
  return unitsOf(text).flatMap((unit, index) => {
    const start = position;
    position += unit[spelling].length;
    return start < to && position > from ? [index] : [];
  });
}

/**
 * The letters of a word that stand in this order in a text, however far apart; none where one is missing.
 *
 * @param {string} text @param {Folded} word @returns {number[]}
 */
export function scatteredIndices(text, { short }) {
  /** @type {number[]} */
  const indices = [];
  unitsOf(text).forEach((unit, index) => {
    if (unit.short === short[indices.length]) indices.push(index);
  });
  return indices.length === short.length ? indices : [];
}
