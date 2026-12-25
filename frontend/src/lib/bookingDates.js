// @ts-check

import { ENGLISH_MONTHS, MONTHS } from './bookingWords.js';
import { dateOf } from './localDates.js';

/**
 * @typedef {{ index: number, end: number, dayFirst: string, monthFirst: string }} WrittenDate
 *   the two readings differ only where the whole date is written in numbers; '' is none
 */

const MONTH = `(?:${MONTHS.join('|')})(?![a-z])`;
const ORDINAL = '(?:st|nd|rd|th|er|\\.|º)?';
const yearCalled = (/** @type {string} */ name) =>
  `(?:,? ?(?:del? |of )?(?<${name}>\\d{4}))?(?!\\d)`;

// None repeats what already repeats, so a text is read in one go however it is made.
const ISO = '(?<isoYear>\\d{4})-(?<isoMonth>\\d\\d)-(?<isoDay>\\d\\d)(?!\\d)';
const NUMBERS =
  '(?<one>\\d{1,2})(?<mark>[./-])(?<two>\\d{1,2})\\k<mark>(?<year>\\d{4}|\\d\\d)(?!\\d)';
const DAY_FIRST = `(?<day>\\d{1,2})${ORDINAL} ?(?:de |of )?(?<month>${MONTH})\\.?${yearCalled('dayYear')}`;
// "4 to 6 June 2027": the first day has its month and its year from the second.
const RANGE_START = `(?<from>\\d{1,2})${ORDINAL} ?(?:-|–|to|bis|al?|au|ate|tot) ?(?=\\d{1,2}${ORDINAL} ?(?:de )?(?<fromMonth>${MONTH})\\.?${yearCalled('fromYear')})`;
const MONTH_FIRST = `(?<usMonth>${ENGLISH_MONTHS})\\.? (?<usDay>\\d{1,2})(?!\\d)${ORDINAL}${yearCalled('usYear')}`;
const WRITTEN_DATE = new RegExp(
  `(?<![a-z\\d])(?:${[ISO, NUMBERS, DAY_FIRST, RANGE_START, MONTH_FIRST].join('|')})`,
  'g',
);

const monthOf = (/** @type {string} */ name) =>
  MONTHS.findIndex((names) => names.split('|').includes(name)) + 1;

/** Without a year it is the next such day. @param {{ day: string, month: string, year?: string, today: string }} parts */
function namedDate({ day, month, year, today }) {
  const parts = { month: monthOf(month), day: Number(day) };
  if (year) return dateOf({ year: Number(year), ...parts });
  const thisYear = Number(today.slice(0, 4));
  const date = dateOf({ year: thisYear, ...parts });
  return date >= today ? date : dateOf({ year: thisYear + 1, ...parts });
}

/** @param {{ one: string, two: string, year: string }} numbers */
function numericDate({ one, two, year }) {
  const fullYear = Number(year.padStart(4, '20'));
  return {
    dayFirst: dateOf({ year: fullYear, month: Number(two), day: Number(one) }),
    monthFirst: dateOf({ year: fullYear, month: Number(one), day: Number(two) }),
  };
}

const onlyReading = (/** @type {string} */ date) => ({ dayFirst: date, monthFirst: date });

/** @param {Record<string, any>} groups @param {string} today */
function readingsOf(groups, today) {
  if (groups.one) return numericDate(/** @type {any} */ (groups));
  if (groups.isoYear) {
    const [year, month, day] = [groups.isoYear, groups.isoMonth, groups.isoDay].map(Number);
    return onlyReading(dateOf({ year, month, day }));
  }
  const day = groups.day ?? groups.from ?? groups.usDay;
  const month = groups.month ?? groups.fromMonth ?? groups.usMonth;
  const year = groups.dayYear ?? groups.fromYear ?? groups.usYear;
  return onlyReading(namedDate({ day, month, year, today }));
}

/**
 * The dates in a text, in its order.
 *
 * @param {string} folded see foldText
 * @param {string} today where a date has no year
 * @returns {WrittenDate[]}
 */
export const datesIn = (folded, today) =>
  [...folded.matchAll(WRITTEN_DATE)]
    .map((found) => ({
      index: found.index,
      end: found.index + found[0].length,
      ...readingsOf(/** @type {Record<string, any>} */ (found.groups), today),
    }))
    .filter(({ dayFirst, monthFirst }) => dayFirst || monthFirst);
