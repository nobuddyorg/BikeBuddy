// @ts-check

import { ENGLISH_MONTHS, MONTHS } from './bookingWords.js';
import { dateOf, daysBetween } from './localDates.js';
import { MAX_TRIP_DAYS } from './tripLimits.js';

/**
 * @typedef {{ dayFirst: string, monthFirst: string }} Readings they differ only where the whole date
 *   is written in numbers; '' is none
 */
/** @typedef {Readings & { index: number, end: number }} WrittenDate */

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
const UP_TO = ' ?(?:-|–|to|bis(?: zum)?|al?|au|ate|tot) ?';
const RANGE_START = `(?<from>\\d{1,2})${ORDINAL}${UP_TO}(?=\\d{1,2}${ORDINAL} ?(?:de )?(?<fromMonth>${MONTH})\\.?${yearCalled('fromYear')})`;
// "Sat 4.6. - Mon 7.6.2027": only so are two numbers alone a day and a month.
const NUMBERS_RANGE_START = `(?<fromOne>\\d{1,2})(?<fromMark>[./-])(?<fromTwo>\\d{1,2})[./]?${UP_TO}(?=(?:[a-z]{2,10}[.,]{0,2} )?\\d{1,2}\\k<fromMark>\\d{1,2}\\k<fromMark>(?:\\d{4}|\\d\\d)(?!\\d))`;
const MONTH_FIRST = `(?<usMonth>${ENGLISH_MONTHS})\\.? (?<usDay>\\d{1,2})(?!\\d)${ORDINAL}${yearCalled('usYear')}`;
const WRITTEN_DATE = new RegExp(
  `(?<![a-z\\d])(?:${[ISO, NUMBERS, DAY_FIRST, RANGE_START, NUMBERS_RANGE_START, MONTH_FIRST].join('|')})`,
  'g',
);

const monthOf = (/** @type {string} */ name) =>
  MONTHS.findIndex((names) => names.split('|').includes(name)) + 1;

/** Such a day not long before another date, as an arrival before its departure; '' for none. @param {{ month: number, day: number }} parts @param {string | undefined} following */
function dateBefore(parts, following) {
  if (!following) return '';
  const lastYear = Number(following.slice(0, 4));
  const dates = [lastYear, lastYear - 1].map((year) => dateOf({ year, ...parts }));
  const isShortlyBefore = (/** @type {string} */ date) =>
    date <= following && daysBetween(date, following) <= MAX_TRIP_DAYS;
  return dates.find(isShortlyBefore) ?? '';
}

/**
 * Without a year it is the day before the date that follows in the text, else the next such day.
 *
 * @param {{ day: string, month: string, year?: string }} written
 * @param {{ today: string, following?: Readings }} context
 */
function namedDate({ day, month, year }, { today, following }) {
  const parts = { month: monthOf(month), day: Number(day) };
  if (year) return dateOf({ year: Number(year), ...parts });
  const before = dateBefore(parts, following?.dayFirst || following?.monthFirst);
  if (before) return before;
  const thisYear = Number(today.slice(0, 4));
  const date = dateOf({ year: thisYear, ...parts });
  return date >= today ? date : dateOf({ year: thisYear + 1, ...parts });
}

/** @param {{ fromOne: string, fromTwo: string }} numbers @param {Readings} [following] */
const numericStart = ({ fromOne, fromTwo }, following) => ({
  dayFirst: dateBefore({ month: Number(fromTwo), day: Number(fromOne) }, following?.dayFirst),
  monthFirst: dateBefore({ month: Number(fromOne), day: Number(fromTwo) }, following?.monthFirst),
});

/** @param {{ one: string, two: string, year: string }} numbers */
function numericDate({ one, two, year }) {
  const fullYear = Number(year.padStart(4, '20'));
  return {
    dayFirst: dateOf({ year: fullYear, month: Number(two), day: Number(one) }),
    monthFirst: dateOf({ year: fullYear, month: Number(one), day: Number(two) }),
  };
}

const onlyReading = (/** @type {string} */ date) => ({ dayFirst: date, monthFirst: date });

/** @param {Record<string, any>} groups @param {{ today: string, following?: Readings }} context @returns {Readings} */
function readingsOf(groups, context) {
  if (groups.one) return numericDate(/** @type {any} */ (groups));
  if (groups.fromOne) return numericStart(/** @type {any} */ (groups), context.following);
  if (groups.isoYear) {
    const [year, month, day] = [groups.isoYear, groups.isoMonth, groups.isoDay].map(Number);
    return onlyReading(dateOf({ year, month, day }));
  }
  const day = groups.day ?? groups.from ?? groups.usDay;
  const month = groups.month ?? groups.fromMonth ?? groups.usMonth;
  const year = groups.dayYear ?? groups.fromYear ?? groups.usYear;
  return onlyReading(namedDate({ day, month, year }, context));
}

/**
 * The dates in a text, in its order.
 *
 * @param {string} folded see foldText
 * @param {string} today for a date whose year is not to be found in the text
 * @returns {WrittenDate[]}
 */
export function datesIn(folded, today) {
  /** @type {WrittenDate[]} */
  const dates = [];
  // From the end: a date without a year has it from the one behind it.
  for (const found of [...folded.matchAll(WRITTEN_DATE)].toReversed()) {
    const groups = /** @type {Record<string, any>} */ (found.groups);
    const readings = readingsOf(groups, { today, following: dates.at(-1) });
    const isDay = readings.dayFirst || readings.monthFirst;
    if (isDay) dates.push({ index: found.index, end: found.index + found[0].length, ...readings });
  }
  return dates.toReversed();
}
