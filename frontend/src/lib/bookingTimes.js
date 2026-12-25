// @ts-check

import { FROM, JOINING, MIDNIGHT, NOON, UNTIL, wholeWord } from './bookingWords.js';

/** @typedef {'' | 'a' | 'p'} Half of the day, as in 3 pm */
/**
 * @typedef {{
 *   hour: number, minutes: number, half: Half, isMarked: boolean, isSure: boolean, index: number, end: number,
 * }} WrittenTime `isMarked` with minutes, as in 15.00, which can still be a price; `isSure` is nothing
 *   but a time
 */

const MINUTES_PER_DAY = 1440;
const MINUTES_PER_HALF_DAY = 720;

const UNIT = 'uhr|uur|hrs|hours|horas|heures|ore|h|am|pm|a\\.m\\.|p\\.m\\.';
const TIME = new RegExp(
  `(?<![\\d.,:/])(\\d{1,2})(?:([:.]| ?h) ?(\\d\\d))?(?!\\d) ?(${UNIT})?(?![a-z])`,
  'g',
);
const CURRENCY = /^ ?(?:€|eur|chf|usd|gbp|\$|£|%)/;
const JOINED = new RegExp(`^ ?(?:-|–|—|${JOINING}|${UNTIL}) ?$`);
const AFTER_FROM = new RegExp(`(?<![a-z])(?:${FROM}) ?$`);
const AFTER_UNTIL = new RegExp(`(?<![a-z])(?:${UNTIL}) ?$`);
// Longer than any of these words.
const WORD_LENGTH = 16;

const NOON_WORD = new RegExp(wholeWord(NOON), 'g');
const MIDNIGHT_WORD = new RegExp(wholeWord(MIDNIGHT), 'g');

/** @param {string} text @returns {WrittenTime[]} */
const timesIn = (text) =>
  [...text.matchAll(TIME)]
    .map((found) => {
      const [whole, hour, mark = '', minutes = '', unit = ''] = found;
      return {
        hour: Number(hour),
        minutes: Number(minutes),
        half: /** @type {Half} */ (/^[ap]/.test(unit) ? unit[0] : ''),
        isMarked: mark !== '',
        isSure: unit !== '' || (mark !== '' && mark !== '.'),
        index: found.index,
        end: found.index + whole.length,
      };
    })
    .filter(
      ({ hour, minutes, end }) =>
        hour <= 24 && minutes <= 59 && !CURRENCY.test(text.slice(end, end + WORD_LENGTH)),
    );

/** 12 am and 24:00 are midnight; "15:00 pm" is what it says without the pm. @param {WrittenTime} time */
function minuteOf({ hour, minutes, half }) {
  if (half === '' || hour > 12) return (hour * 60 + minutes) % MINUTES_PER_DAY;
  return (hour % 12) * 60 + minutes + (half === 'p' ? MINUTES_PER_HALF_DAY : 0);
}

/** "3 - 10 pm" and "11 - 3 pm": the time without a half of the day takes the one that fits. */
function hoursBetween(/** @type {WrittenTime} */ first, /** @type {WrittenTime} */ last) {
  const same = first.half || last.half;
  const other = same === 'p' ? 'a' : 'p';
  const hours = (/** @type {Half} */ from, /** @type {Half} */ until) => ({
    from: minuteOf({ ...first, half: from }),
    until: minuteOf({ ...last, half: until }),
  });
  if (first.half === last.half) return hours(first.half, last.half);
  const alike = hours(same, same);
  if (alike.from < alike.until) return alike;
  return first.half === '' ? hours(other, same) : hours(same, other);
}

/**
 * The first pair of times, or the first after "from", after "until" and without such a word.
 *
 * @param {string} folded a few words about one thing, without its dates (see foldText)
 * @returns {{ from?: number, until?: number, alone?: number }} minutes after midnight
 */
export function hoursIn(folded) {
  const text = folded.replace(NOON_WORD, '12:00').replace(MIDNIGHT_WORD, '24:00');
  const times = timesIn(text);
  const pairEnd = times.findIndex((time, index) => {
    const before = times[index - 1];
    if (!before || !JOINED.test(text.slice(before.end, time.index))) return false;
    return before.isSure || time.isSure || (before.isMarked && time.isMarked);
  });
  if (pairEnd !== -1) return hoursBetween(times[pairEnd - 1], times[pairEnd]);

  const follows = (/** @type {WrittenTime} */ { index }, /** @type {RegExp} */ words) =>
    words.test(text.slice(Math.max(0, index - WORD_LENGTH), index));
  const likely = times.filter(({ isSure, isMarked }) => isSure || isMarked);
  const until = likely.find((time) => follows(time, AFTER_UNTIL));
  // "antes das 11h" ends with a word for "from".
  const from = likely.find((time) => follows(time, AFTER_FROM) && !follows(time, AFTER_UNTIL));
  const alone = likely.find((time) => time.isSure && time !== from && time !== until);
  return {
    ...(from && { from: minuteOf(from) }),
    ...(until && { until: minuteOf(until) }),
    ...(alone && { alone: minuteOf(alone) }),
  };
}
