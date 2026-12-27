// @ts-check

import { AREA_FIELDS } from './placeArea.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripDays.js').Day} Day */
/** @typedef {import('./tripDays.js').Stop} Stop */
/** @typedef {import('./tripDays.js').Idea} Idea */
/** @typedef {{ kind: string } & Record<string, any>} Operation plain data, as it waits in the browser */
/**
 * @typedef {{
 *   obstacle?: (trip: Trip, operation: any) => string, change: (trip: Trip, operation: any) => Trip,
 * }} Rule `obstacle` says why it cannot be done, '' if it can
 */

/**
 * @template {{ id: string }} T
 * @param {T[]} items
 * @param {string} id
 */
export const hasId = (items, id) => items.some((item) => item.id === id);

/**
 * @template {{ id: string }} T
 * @param {T[]} items
 * @param {string} id
 */
export const withoutId = (items, id) => items.filter((item) => item.id !== id);

/** The stops of a day, also those of its plan B. @param {Day} day */
export const allStops = ({ stops, planB }) => [...stops, ...(planB?.stops ?? [])];

/** What has an id in the list, the costs and the papers. @param {Pick<Trip, 'list' | 'costs' | 'papers'>} trip @returns {{ id: string }[]} */
export const helperParts = ({ list = [], costs, papers = [] }) => [
  ...list,
  ...(costs?.lines ?? []),
  ...papers,
];

/** Every id is used once in a trip. @param {Trip} trip @param {string} id */
export const holdsId = (trip, id) => {
  const { days, stays, ideas } = trip;
  const parts = [...days, ...days.flatMap(allStops), ...stays, ...ideas, ...helperParts(trip)];
  return hasId(parts, id);
};

/** @param {Record<string, any>} item @param {readonly string[]} [fields] @returns {any} */
export const without = (item, fields) =>
  Object.fromEntries(Object.entries(item).filter(([field]) => !fields?.includes(field)));

/** @param {object} [changes] */
const areaBefore = (changes) => (changes && 'lat' in changes ? AREA_FIELDS : undefined);

/**
 * What has moved is in the country it was in only if the change says so.
 *
 * @template T
 * @param {T} item
 * @param {{ changes?: object, unset?: string[] }} operation
 * @returns {T}
 */
export const changed = (item, { changes, unset }) => ({
  ...without(without(/** @type {any} */ (item), unset), areaBefore(changes)),
  ...changes,
});

/**
 * @template {{ id: string }} T
 * @param {T[]} items
 * @param {string} id
 * @param {(item: T) => T} change
 */
export const changedAt = (items, id, change) =>
  items.map((item) => (item.id === id ? change(item) : item));

/** @param {Trip} trip @param {string} dayId @param {(day: Day) => Day} change @returns {Trip} */
export const withDay = (trip, dayId, change) => ({
  ...trip,
  days: changedAt(trip.days, dayId, change),
});

/** @param {Trip} trip @param {(stops: Stop[]) => Stop[]} change also of each plan B @returns {Trip} */
export const withAllStops = (trip, change) => ({
  ...trip,
  days: trip.days.map((day) => ({
    ...day,
    stops: change(day.stops),
    ...(day.planB && { planB: { ...day.planB, stops: change(day.planB.stops) } }),
  })),
});

/**
 * Before that one; last where it is gone.
 * @template {{ id: string }} T
 * @param {T[]} items
 * @param {T} item
 * @param {string} beforeId
 */
export function placedBefore(items, item, beforeId) {
  const index = items.findIndex(({ id }) => id === beforeId);
  return items.toSpliced(index === -1 ? items.length : index, 0, item);
}

/**
 * In the order of these ids; what they do not name goes last.
 * @template {{ id: string }} T
 * @param {T[]} items
 * @param {string[]} ids
 */
export function inOrder(items, ids) {
  const placeOf = (/** @type {T} */ { id }) => (ids.includes(id) ? ids.indexOf(id) : ids.length);
  return items.toSorted((one, other) => placeOf(one) - placeOf(other));
}

/** @param {string[]} notes */
export const joinedNotes = (notes) => notes.filter((note) => note.trim()).join('\n');

/** An idea needs a name, a stop whose name is still looked up has none. @param {Stop} stop @returns {Idea} */
export const asIdea = ({ id, name, lat, lon }) => ({
  id,
  name: name.trim() || `${lat}, ${lon}`,
  note: '',
  lat,
  lon,
});

/** Points that only steer the line mean nothing without it. @param {Stop[]} stops */
export const ideasOf = (stops) => stops.filter(({ through }) => !through).map(asIdea);

/** Without those that are in the trip already, here or on another day. @param {Trip} trip @param {Stop[]} stops */
export const newStops = (trip, stops) => stops.filter(({ id }) => !holdsId(trip, id));

/** @param {boolean} isGone */
export const goneIf = (isGone) => (isGone ? 'gone' : '');

/** @type {(trip: Trip, operation: { dayId: string }) => string} */
export const dayGone = ({ days }, { dayId }) => goneIf(!hasId(days, dayId));
