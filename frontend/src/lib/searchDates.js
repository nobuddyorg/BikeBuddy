// @ts-check

import { addDays } from './localDates.js';
import { fold, startsWith } from './searchText.js';

// Words that name a day, a month or a year, as a rider types them: "June", "Jun 2026", "14 June",
// "14.06.2026", "2026-06-14", "06/2026".

/** @typedef {import('./searchText.js').Folded} Folded */
/** @typedef {{ year: number, month: number, day: number }} Day `month` from 1 */
/** @typedef {'day' | 'month' | 'year'} Part */
/** @typedef {(day: Day) => boolean} DayTest */

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);
// "ma" is not March yet: every ride of March and May would come and go while a name is typed.
const FEWEST_LETTERS = 3;
const SHORT_NUMBER = /^\d{1,2}$/;
const YEAR = /^\d{4}$/;

/** The long and the short name of each, as in "March" and the Dutch "mrt". @param {string} locale */
function monthNames(locale) {
  const formats = /** @type {const} */ (['long', 'short']).map(
    (month) => new Intl.DateTimeFormat(locale, { month, timeZone: 'UTC' }),
  );
  return MONTHS.map((month) => ({
    month,
    names: formats.map((format) => fold(format.format(Date.UTC(2000, month - 1)))),
  }));
}

/** @param {string} locale @returns {Part[]} in which order a date without a name is written */
const shortOrder = (locale) =>
  new Intl.DateTimeFormat(locale)
    .formatToParts(0)
    .flatMap(({ type }) => (type === 'day' || type === 'month' ? [type] : []));

/** What the short numbers among the words say, in their order. @param {{ words: Folded[], namesMonth: boolean, locale: string }} query @returns {Part[]} */
function partsOfNumbers({ words, namesMonth, locale }) {
  if (namesMonth) return ['day'];
  const numbers = words.filter(({ long }) => SHORT_NUMBER.test(long));
  const years = words.filter(({ long }) => YEAR.test(long));
  if (numbers.length === 2) return years[0] === words[0] ? ['month', 'day'] : shortOrder(locale);
  // Only beside a year.
  return /** @type {Part[]} */ (['month']).slice(0, years.length);
}

/**
 * For each word, whether it is said of a day; of a word that names nothing of the kind, never.
 *
 * @param {Folded[]} words @param {string} locale @returns {DayTest[]}
 */
export function dayTests(words, locale) {
  const names = monthNames(locale);
  const monthsOf = (/** @type {Folded} */ word) =>
    word.long.length < FEWEST_LETTERS
      ? []
      : names
          .filter((month) => month.names.some((name) => startsWith(name, word)))
          .map(({ month }) => month);
  const namesMonth = words.some((word) => monthsOf(word).length > 0);
  const parts = partsOfNumbers({ words, namesMonth, locale });
  return words.map((word) => {
    const number = Number(word.long);
    if (YEAR.test(word.long)) return ({ year }) => year === number;
    if (SHORT_NUMBER.test(word.long)) {
      const part = parts.shift();
      return (day) =>
        Object.entries(day).some(([name, value]) => name === part && value === number);
    }
    const months = monthsOf(word);
    return ({ month }) => months.includes(month);
  });
}

/** Where the rider is, as the lists show it. @param {string} [instant] of a ride @returns {Day[]} none for a ride without one */
export function dayOfRide(instant) {
  if (!instant) return [];
  const time = new Date(instant);
  return [{ year: time.getFullYear(), month: time.getMonth() + 1, day: time.getDate() }];
}

/** @param {{ startDate?: string, dayCount?: number }} trip @returns {Day[]} */
export function daysOfTrip({ startDate, dayCount = 0 }) {
  if (!startDate) return [];
  return Array.from({ length: dayCount }, (_, index) => {
    const [year, month, day] = addDays(startDate, index).split('-').map(Number);
    return { year, month, day };
  });
}
