// @ts-check

import { foldText } from './foldText.js';
import { jsonAsLines } from './itineraryJson.js';
import { QUOTES, dayHead, readRoute } from './itineraryLine.js';
import { isWay } from './itineraryPlaces.js';
import { TRIP } from './itineraryWords.js';
import { MAX_DAY_STOPS, MAX_NAME_LENGTH, MAX_TRIP_DAYS } from './tripLimits.js';
import { trimMarksAtEnd } from './trimMarks.js';

/** @typedef {{ title: string, places: string[], isRest: boolean, km: number, startsElsewhere: boolean }} ItineraryDay
 *   `km` as written, 0 for none; `startsElsewhere` than the day before ended */
/** @typedef {{ name: string, days: ItineraryDay[], unread: string[], isShortened: boolean }} Itinerary */
/** @typedef {Omit<ItineraryDay, 'startsElsewhere'> & { isOpen: boolean }} DayInWork `isOpen` for places in the lines below */

const MAX_CHARACTERS = 20_000;
// A start, the stops a day holds and an end.
const MAX_DAY_PLACES = MAX_DAY_STOPS + 2;
// Longer lines below a day are what an assistant tells about it.
const MAX_NAME_WORDS = 6;

const EMPHASIS = /[*_`]/g;
const BEFORE_TEXT = /^[^\p{L}\p{N}]+/u;
const TRIP_NAME = new RegExp(`^(?:${TRIP}) ?: ?`);

/** Only whole lines: half a line could name another place. @param {string} text */
function shortened(text) {
  if (text.length <= MAX_CHARACTERS) return text;
  const read = text.slice(0, MAX_CHARACTERS);
  return read.slice(0, read.lastIndexOf('\n') + 1);
}

/** @param {string} text */
const linesOf = (text) =>
  text
    .normalize('NFC')
    .split('\n')
    .map((line) => line.replace(EMPHASIS, '').replace(/\s+/g, ' ').replace(BEFORE_TEXT, ''))
    .map((line) => trimMarksAtEnd(line, QUOTES))
    .filter((line) => line !== '');

/** "Over the passes: Colmar > Titisee": the route, and the title before it. @param {string} text */
function titledRoute(text) {
  const colon = text.indexOf(': ');
  const title = text.slice(0, Math.max(0, colon));
  const route = readRoute(text.slice(colon + 1));
  const isTitled = !isWay(title) && route.places.length > 1;
  return isTitled ? { title, ...route } : { title: '', ...readRoute(text) };
}

/** Whether a line below a day only says where it leads, or that it is a rest. @param {string} line @param {string[]} places */
const isListOfPlaces = (line, places) =>
  !/[:!?]/.test(line) &&
  !line.endsWith('.') &&
  places.every((place) => place.split(' ').length <= MAX_NAME_WORDS);

const placeKey = (/** @type {string} */ place) =>
  foldText(place).split(',')[0].replaceAll('ß', 'ss');

/** Where the days before this one have led. @param {DayInWork[]} days @param {number} index */
const reachedBefore = (days, index) =>
  days
    .slice(0, index)
    .flatMap(({ places }) => places)
    .at(-1);

/** @param {DayInWork} day @param {number} index @param {DayInWork[]} days @returns {ItineraryDay} */
function finished({ title, places, isRest, km }, index, days) {
  const reached = reachedBefore(days, index);
  // One place alone is where a day ends, but where a rest begins too.
  const [start] = isRest || places.length > 1 ? places : [];
  const startsElsewhere =
    start !== undefined && reached !== undefined && placeKey(start) !== placeKey(reached);
  return { title, places, isRest, km, startsElsewhere };
}

/** @param {import('./itineraryLine.js').DayHead} head @returns {{ days: DayInWork[], unread: string[] }} */
function daysAt({ first, last, head, note, behind }) {
  const { title, places, isRest, km, remarks } = titledRoute(behind);
  // A long rest is several days; a route is one, whatever stands before it.
  const count = isRest ? Math.max(1, last - first + 1) : 1;
  return {
    days: Array.from({ length: count }, () => ({
      title,
      places: [...places],
      isRest,
      km,
      isOpen: !isRest && places.length < 2,
    })),
    unread: [last > first && !isRest ? head : '', note, ...remarks].filter(Boolean),
  };
}

/**
 * Takes the places of a line below a day into it.
 *
 * @param {DayInWork | undefined} day
 * @param {string} line
 * @returns {string[]} what is left of the line: all of it where it names no places of the day
 */
function takeLine(day, line) {
  const { places, isRest, km, remarks } = readRoute(dayHead(line)?.behind ?? line);
  if (!day?.isOpen || !isListOfPlaces(line, places)) return [line];
  const isRoute = places.length > 1;
  // "Day 2: Over the passes", and the route below it.
  if (isRoute && day.places.length === 1) day.title = day.places.splice(0)[0];
  day.places.push(...places);
  day.km += km;
  day.isRest = isRest;
  day.isOpen = !isRoute && !isRest;
  return remarks;
}

/** What each line that starts a day says. @param {string[]} lines */
function dayReader(lines) {
  // "1." is a day only where no line says "Day 1": there it numbers the places.
  const isWorded = lines.some((line) => dayHead(line)?.isNumberOnly === false);
  return (/** @type {string} */ line) => {
    const head = dayHead(line);
    if (!head || head.isNumberOnly === isWorded) return undefined;
    const read = daysAt(head);
    return isWorded || !read.days[0].isOpen ? read : undefined;
  };
}

/** @param {string[]} lines @returns {{ name: string, days: DayInWork[], unread: string[] }} */
function readLines(lines) {
  const readDays = dayReader(lines);
  const isName = (/** @type {string} */ line) =>
    TRIP_NAME.test(foldText(line)) && line.length <= MAX_NAME_LENGTH;
  const nameLine = lines.find(isName) ?? '';
  /** @type {DayInWork[]} */
  const days = [];
  const unread = lines.flatMap((line) => {
    if (line === nameLine) return [];
    const read = readDays(line);
    if (!read) return takeLine(days.at(-1), line);
    if (days.length + read.days.length > MAX_TRIP_DAYS) return [line];
    days.push(...read.days);
    return read.unread;
  });
  return { name: nameLine.slice(nameLine.indexOf(':') + 1).trim(), days, unread };
}

/**
 * The days and places in a text by an assistant or a friend, in any of our languages, whatever is
 * around them. What is not understood is answered as `unread`, never dropped.
 *
 * @param {string} text
 * @returns {Itinerary}
 */
export function readItinerary(text) {
  const { name, days, unread } = readLines(linesOf(jsonAsLines(shortened(text))));
  const tooMany = days.map(({ places }) =>
    places.splice(MAX_DAY_PLACES - 1, places.length - MAX_DAY_PLACES),
  );
  return {
    name,
    days: days.map(finished),
    unread: [
      ...unread,
      ...tooMany.filter(({ length }) => length > 0).map((places) => places.join(' > ')),
    ],
    isShortened: text.length > MAX_CHARACTERS,
  };
}
