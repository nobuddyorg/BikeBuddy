// @ts-check

import { dayHead, readRoute } from './itineraryLine.js';

// An assistant asked for lines may still answer in JSON, with names of its own for the same things.

const REST_KEY = /^(?:is)?[_ ]?rest(?:[_ ]?day)?$/i;
const NAME_KEY = /^(?:trip|name|title)$/i;
const DAY_KEY = /^day$/i;
/** Texts beside the places. */
const ASIDE_KEY =
  /^(?:day|date|title|theme|type|kind|notes?|description|comments?|highlights?|weather)$/i;
const TIME_KEY = /time|duration|hours/i;
const DISTANCE_KEY = /km|distance/i;
const DISTANCE = /^[^\p{L}\d]*(\d[\d.,]*)(?: ?km)?$/iu;
const KIND_KEY = /^(?:type|kind)$/i;
// Where a day starts and ends, beside a list of its stops and in whatever order it is written.
const START_KEY = /^(?:from|start|origin|departure)/i;
const END_KEY = /^(?:to(?![a-z])|end|destination|arrival|overnight|night|sleep|stay)/i;

const CODE_FENCE = /`{3}\w*\s*$/;

const isObject = (/** @type {unknown} */ value) => typeof value === 'object' && value !== null;

/** @param {unknown} value */
const asText = (value) =>
  (typeof value === 'string' ? value : JSON.stringify(value)).replace(/\s+/g, ' ');

/** @param {[string, unknown][]} entries */
const asides = (entries) => entries.map(([key, value]) => `${key}: ${asText(value)}`);

/** `{ name, country }` as well as a name, and what else is said about the place. @param {unknown} place */
function readPlace(place) {
  if (!isObject(place)) return { name: asText(place), others: [] };
  const entries = Object.entries(/** @type {object} */ (place));
  const names = entries.filter(([, value]) => typeof value === 'string').slice(0, 2);
  return {
    name: names.map(([, value]) => value).join(', '),
    others: asides(entries.filter((entry) => !names.includes(entry))),
  };
}
const routeOf = (/** @type {unknown[]} */ places) =>
  places.map((place) => readPlace(place).name).join(' > ');
const othersOf = (/** @type {unknown} */ place) => readPlace(place).others;

/** As written, '' where this is none. @param {[string, unknown]} entry */
const kilometresOf = ([key, value]) =>
  (DISTANCE_KEY.test(key) && DISTANCE.exec(asText(value))?.[1]) || '';
const isRestFlag = (/** @type {[string, unknown]} */ [key, value]) =>
  REST_KEY.test(key) && typeof value === 'boolean';
const isRest = (/** @type {[string, unknown]} */ [key, value]) =>
  (REST_KEY.test(key) && Boolean(value)) || (KIND_KEY.test(key) && readRoute(asText(value)).isRest);

/** "Day 4", of a day that says so itself. @param {unknown} value */
const dayWritten = (value) =>
  [asText(value), `Day ${asText(value)}`]
    .map(dayHead)
    .find((head) => head?.isNumberOnly === false && head.behind === '')?.head;

/** The start first and the end last; none twice that the list has already. @param {[string, unknown][]} texts @param {unknown[]} list */
function fromStartToEnd(texts, list) {
  const starts = texts.filter(([key]) => START_KEY.test(key));
  const ends = texts.filter(([key]) => END_KEY.test(key));
  const between = texts.filter((text) => ![...starts, ...ends].includes(text));
  const isNew =
    (/** @type {unknown[]} */ listed) =>
    (/** @type {[string, unknown]} */ [, value]) =>
      listed.every((place) => readPlace(place).name !== readPlace(value).name);
  const others = list.length > 0 ? [] : between;
  return {
    named: [...starts, ...others, ...ends],
    places: [
      ...starts.filter(isNew(list.slice(0, 1))).map(([, value]) => value),
      ...list,
      ...others.map(([, value]) => value),
      ...ends.filter(isNew(list.slice(-1))).map(([, value]) => value),
    ],
  };
}

/** @param {[string, unknown][]} entries */
function placesIn(entries) {
  const list = entries.find(([, value]) => Array.isArray(value));
  const isPlace = (/** @type {[string, unknown]} */ [key, value]) =>
    typeof value === 'string'
      ? ![ASIDE_KEY, TIME_KEY].some((aside) => aside.test(key)) && !kilometresOf([key, value])
      : value !== list?.[1] && isObject(value) && (START_KEY.test(key) || END_KEY.test(key));
  const texts = entries.filter(isPlace);
  const { named, places } = fromStartToEnd(texts, /** @type {unknown[]} */ (list?.[1] ?? []));
  return { named: list ? [list, ...named] : named, places };
}

/** @param {unknown} day @param {number} index @returns {string[]} the line of the day, then what else it says */
function dayLines(day, index) {
  const head = `Day ${index + 1}`;
  if (Array.isArray(day)) return [`${head}: ${routeOf(day)}`, ...day.flatMap(othersOf)];
  if (!isObject(day)) return [dayHead(asText(day)) ? asText(day) : `${head}: ${asText(day)}`];
  const entries = Object.entries(/** @type {object} */ (day));
  const count = entries.find(([key, value]) => DAY_KEY.test(key) && dayWritten(value));
  const { named, places } = placesIn(entries);
  const distance = entries.find((entry) => kilometresOf(entry));
  const others = entries.filter(
    (entry) => ![...named, distance, count].includes(entry) && !isRestFlag(entry),
  );
  const written = count ? dayWritten(count[1]) : head;
  const rest = entries.some(isRest) ? 'Rest in ' : '';
  const km = distance ? ` (${kilometresOf(distance)} km)` : '';
  return [
    `${written}: ${rest}${routeOf(places)}${km}`,
    ...places.flatMap(othersOf),
    ...asides(others),
  ];
}

/** @param {unknown} answer */
function linesOf(answer) {
  if (Array.isArray(answer)) return answer.flatMap(dayLines);
  const entries = Object.entries(/** @type {object} */ (answer));
  const days = /** @type {[string, unknown[]]} */ (
    entries.find(([, value]) => Array.isArray(value))
  );
  const name = entries.find(([key, value]) => NAME_KEY.test(key) && typeof value === 'string');
  const others = entries.filter((entry) => entry !== days && entry !== name);
  return [
    ...(name ? [`Trip: ${asText(name[1])}`] : []),
    ...asides(others),
    ...days[1].flatMap(dayLines),
  ];
}

/**
 * The same as lines of the layout we ask for, with what stands around the JSON.
 *
 * @param {string} text
 * @returns {string} the text itself where it holds no days in JSON
 */
export function jsonAsLines(text) {
  const start = text.search(/[[{]/);
  const end = Math.max(text.lastIndexOf(']'), text.lastIndexOf('}')) + 1;
  try {
    const answer = JSON.parse(text.slice(start, end));
    const { trip, ...others } = answer;
    const lines = isObject(trip)
      ? [...asides(Object.entries(others)), ...linesOf(trip)]
      : linesOf(answer);
    return lines.length > 0
      ? [text.slice(0, start).replace(CODE_FENCE, ''), ...lines, text.slice(end)].join('\n')
      : text;
  } catch {
    // No JSON, or none with days in it.
    return text;
  }
}
