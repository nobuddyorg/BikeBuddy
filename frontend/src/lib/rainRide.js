// @ts-check

// Where the rider is on the rain map, and what to call it.

import { bestLineOf } from './dayPlaces.js';
import { kmAt, pointAtKm } from './daySchedule.js';
import { distanceKm } from './earthDistance.js';
import { STEP_MINUTES } from './rainPictures.js';

/** @typedef {import('./earthDistance.js').Position} Position */
/** @typedef {{ parts: import('./daySchedule.js').Part[], arrivals: number[] }} Schedule */

const HOURS_PER_DAY = 24;
const LAST_OF_DAY = HOURS_PER_DAY * 60 - STEP_MINUTES;
const floorToStep = (/** @type {number} */ minute) =>
  Math.floor(minute / STEP_MINUTES) * STEP_MINUTES;

/** Further away, a name says nothing about where the rider is. */
const NEAR_KM = 15;

/** On the line of the day, before and after the ride at its ends. @param {{ route: import('./tripRoutes.js').Route, schedule: Schedule }} ride @param {number} minute @returns {Position} */
export function riderAt({ route, schedule }, minute) {
  const [lat, lon] = pointAtKm(bestLineOf(route), kmAt(schedule, minute));
  return { lat, lon };
}

/** @param {Schedule} schedule @returns {import('./rainPictures.js').Span} */
export const spanOf = ({ arrivals }) => ({
  fromMinute: arrivals[0],
  toMinute: arrivals[arrivals.length - 1],
});

/** Neither before nor after the ride, nor at a stop or on a break. @param {Schedule} schedule @param {number} minute */
export const isRiding = ({ parts }, minute) =>
  parts.some(
    ({ kind, fromMinute, toMinute }) =>
      kind === 'ride' && minute >= fromMinute && minute < toMinute,
  );

/** Where the slider begins: when the rider leaves, or now during the ride. @param {import('./rainPictures.js').Span} ride @param {number} nowMinute of that day */
export function firstMinute({ fromMinute, toMinute }, nowMinute) {
  const isOver = nowMinute >= toMinute;
  return floorToStep(isOver ? fromMinute : Math.max(nowMinute, fromMinute));
}

/** Where it ends: with the day, or in the night with the ride. @param {import('./rainPictures.js').Span} ride */
export const lastMinute = ({ toMinute }) =>
  Math.max(LAST_OF_DAY, floorToStep(toMinute + STEP_MINUTES - 1));

/**
 * How roughly pictures tell the time of the rain on what is left of the ride: the hours they sum up, over
 * all its steps.
 *
 * @param {import('./rainPictures.js').PictureAt} pictureAt
 * @param {{ ride: import('./rainPictures.js').Span, nowMinute: number }} left
 */
export function roughness(pictureAt, { ride: { fromMinute, toMinute }, nowMinute }) {
  let hours = 0;
  const first = floorToStep(Math.max(fromMinute, nowMinute));
  for (let minute = first; minute < toMinute; minute += STEP_MINUTES) {
    hours += pictureAt(minute)?.hours ?? HOURS_PER_DAY;
  }
  return hours;
}

/** The name of the nearest place, if one is near. @param {(Position & { name: string })[]} places @param {Position} rider */
export function placeNear(places, rider) {
  const [nearest] = places
    .map((place) => ({ name: place.name, km: distanceKm(rider, place) }))
    .filter(({ name, km }) => name && Math.round(km) <= NEAR_KM)
    .toSorted((one, other) => one.km - other.km);
  return nearest?.name;
}
