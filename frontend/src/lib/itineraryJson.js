// @ts-check

import { dayHead } from './itineraryLine.js';

// An assistant asked for lines may still answer in JSON, with names of its own for the same things.

const REST_KEY = /^(?:is)?[_ ]?rest(?:[_ ]?day)?$/i;
const NAME_KEY = /^(?:trip|name|title)$/i;
const DAY_KEY = /^day$/i;
/** Texts beside the places. */
const ASIDE_KEY = /^(?:date|title|theme|notes?|description|comments?|highlights?)$/i;
const DISTANCE_KEY = /km|distance/i;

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

const isCount = (/** @type {[string, unknown]} */ [key, value]) =>
  DAY_KEY.test(key) && typeof value === 'number';
const isRestFlag = (/** @type {[string, unknown]} */ [key, value]) =>
  REST_KEY.test(key) && typeof value === 'boolean';

/** @param {unknown} day @param {number} index @returns {string[]} the line of the day, then what else it says */
function dayLines(day, index) {
  const head = `Day ${index + 1}: `;
  if (Array.isArray(day)) return [head + routeOf(day), ...day.flatMap(othersOf)];
  if (!isObject(day)) return [dayHead(asText(day)) ? asText(day) : head + asText(day)];
  const entries = Object.entries(/** @type {object} */ (day));
  const list = entries.find(([, value]) => Array.isArray(value));
  const named = list
    ? [list]
    : entries.filter(([key, value]) => typeof value === 'string' && !ASIDE_KEY.test(key));
  const places = named.flatMap(([, value]) => value);
  const rest = entries.find(([key, value]) => REST_KEY.test(key) && value);
  const distance = entries.find(
    ([key, value]) => DISTANCE_KEY.test(key) && typeof value === 'number',
  );
  const others = entries.filter(
    (entry) => ![...named, distance].includes(entry) && !isCount(entry) && !isRestFlag(entry),
  );
  const route = routeOf(places) + (distance ? ` (${distance[1]} km)` : '');
  return [
    head + (rest ? `Rest in ${route}` : route),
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
