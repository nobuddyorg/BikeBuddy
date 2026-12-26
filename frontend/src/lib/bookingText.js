// @ts-check

import { contactIn } from './bookingContact.js';
import { datesIn } from './bookingDates.js';
import { isStay, nightsOf } from './bookingNights.js';
import { hoursIn } from './bookingTimes.js';
import { CHECK_IN, CHECK_OUT, ENGLISH, NIGHTS, OTHER_SUBJECT, wholeWord } from './bookingWords.js';
import { foldText } from './foldText.js';
import { AND } from './itineraryWords.js';

/** @typedef {import('./bookingDates.js').WrittenDate} WrittenDate */
/** @typedef {{ start: number, end: number }} Section */
/**
 * @typedef {{
 *   name?: string, address?: string, phone?: string, website?: string,
 *   bookedFrom?: string, bookedNights?: number,
 *   checkInFromMinute?: number, checkInUntilMinute?: number, checkOutUntilMinute?: number,
 * }} BookedStay as a trip keeps them
 */

const MAX_CHARACTERS = 20_000;
// What stands farther from "check-in" is about something else.
const SECTION_LENGTH = 160;
// Arrival and departure side by side, as in a table.
const DATES_APART = 60;

const SUBJECT = new RegExp(
  `(?<arriving>${wholeWord(CHECK_IN)})|(?<leaving>${wholeWord(CHECK_OUT)})|${wholeWord(OTHER_SUBJECT)}`,
  'g',
);
const NIGHT_COUNT = new RegExp(
  `(?<![\\d.,:/-])(\\d{1,2}) ?${wholeWord(NIGHTS)}|${wholeWord(NIGHTS)}: ?(\\d{1,2})(?!\\d)`,
  'g',
);
const NOTHING_BETWEEN = new RegExp(`^[^a-z\\d]*(?:(?:${AND})[^a-z\\d]*)?$`);
const ENGLISH_WORD = new RegExp(wholeWord(ENGLISH));

/** What is said about arriving and about leaving, each up to the next subject. @param {string} folded */
function sectionsIn(folded) {
  const subjects = [...folded.matchAll(SUBJECT)];
  const sections = subjects.map(({ index, groups }, position) => ({
    groups: /** @type {Record<string, string | undefined>} */ (groups),
    start: index,
    end: Math.min(index + SECTION_LENGTH, subjects[position + 1]?.index ?? folded.length),
  }));
  // "Check-in Check-out", a heading over both: what follows is not about leaving alone.
  const isInHeading = (/** @type {number} */ position) => {
    const { groups, start, end } = sections[position - 1] ?? { groups: {}, start: 0, end: 0 };
    const { arriving = '' } = groups;
    return arriving !== '' && NOTHING_BETWEEN.test(folded.slice(start + arriving.length, end));
  };
  return {
    arriving: sections.filter(({ groups }) => groups.arriving),
    leaving: sections.filter(({ groups }, position) => groups.leaving && !isInHeading(position)),
  };
}

/** As long as before, but no date can be taken for a time. @param {string} folded @param {WrittenDate[]} dates */
function withoutDates(folded, dates) {
  let rest = 0;
  const parts = dates.map(({ index, end }) => {
    const before = folded.slice(rest, index);
    rest = end;
    return before + '#'.repeat(end - index);
  });
  return parts.join('') + folded.slice(rest);
}

/** @param {WrittenDate[]} dates @param {{ arriving: Section[], leaving: Section[] }} sections */
function stayDates(dates, { arriving, leaving }) {
  const within = (/** @type {Section[]} */ sections) =>
    dates.find(({ index }) =>
      sections.some(({ start, end }) => Math.min(Math.max(index, start), end - 1) === index),
    );
  const arrival = within(arriving);
  const departure = within(leaving);
  if (arrival && departure) return { arrival, departure };
  const stays = dates
    .slice(1)
    .map((date, index) => ({ arrival: dates[index], departure: date }))
    .filter((stay) => stay.departure.index - stay.arrival.end <= DATES_APART && isStay(stay));
  if (!arrival && !departure) return stays[0] ?? {};
  const known = stays.find((stay) => stay.arrival === arrival || stay.departure === departure);
  return known ?? { arrival, departure };
}

/** What is said first counts. @param {string} text @param {Section[]} sections @returns {ReturnType<typeof hoursIn>} */
const hoursWithin = (text, sections) =>
  Object.assign(
    {},
    ...sections.map(({ start, end }) => hoursIn(text.slice(start, end))).toReversed(),
  );

/** @param {Record<string, unknown>} values */
const known = (values) =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));

/**
 * What a booking confirmation says, in any of our languages; the rider confirms each before it is
 * taken over. The text is read here and goes nowhere.
 *
 * @param {string} text
 * @param {{ today: string }} context for a date without a year
 * @returns {{ found: BookedStay, unclear: { bookedFrom?: string, bookedNights?: number }, isShortened: boolean }}
 *   `unclear` is another way to read the same words; `isShortened`: too long, only its beginning was read
 */
export function readBooking(text, { today }) {
  const read = text
    .slice(0, MAX_CHARACTERS)
    .normalize('NFC')
    .replace(/[^\S\n]+/g, ' ');
  const folded = foldText(read);
  const dates = datesIn(folded, today);
  const undated = withoutDates(folded, dates);
  const sections = sectionsIn(folded);
  const checkIn = hoursWithin(undated, sections.arriving);
  const checkOut = hoursWithin(undated, sections.leaving);
  const nights = nightsOf({
    ...stayDates(dates, sections),
    counts: [...undated.matchAll(NIGHT_COUNT)].map(([, before, after]) => Number(before ?? after)),
    isEnglish: ENGLISH_WORD.test(folded),
  });
  return {
    found: known({
      ...contactIn(read, undated),
      ...nights.found,
      checkInFromMinute: checkIn.from ?? checkIn.alone,
      checkInUntilMinute: checkIn.until,
      checkOutUntilMinute: checkOut.until ?? checkOut.alone ?? checkOut.from,
    }),
    unclear: nights.unclear,
    isShortened: text.length > MAX_CHARACTERS,
  };
}
