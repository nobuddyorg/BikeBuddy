// @ts-check

// Where the rider is at each moment of a day.

import { outlineOf } from './dayPlaces.js';
import { kmAt, placesAlong } from './daySchedule.js';

/** @typedef {import('./tripDays.js').Position} Position */
/** @typedef {import('./daySchedule.js').Part} Part */
/** @typedef {{ schedule: { parts: Part[] }, route: any, sinceMinute?: number }} Way a route with its outline, and when it is ridden; what was over at `sinceMinute` is left out */
/** @typedef {{ fromMinute: number, toMinute: number, fromKm: number, toKm: number, place: Position }} Step `place` is where it begins */

const STEP_MINUTES = 15;

/** @typedef {(km: number) => Position} PositionAt */

/** Measuring a line takes long, and a day is looked at with many departures and dates. @type {WeakMap<object, PositionAt>} */
const measured = new WeakMap();

/** @param {any} route @returns {PositionAt} */
function measure(route) {
  const placeAt = placesAlong(outlineOf(route));
  return (km) => {
    const [lat, lon] = placeAt(km);
    return { lat, lon };
  };
}

/** Finds the place so many kilometres from the start. @param {any} route which never changes @returns {PositionAt} */
export function positionsOn(route) {
  const positionAt = measured.get(route) ?? measure(route);
  measured.set(route, positionAt);
  return positionAt;
}

/**
 * The day from the departure to the arrival, cut at each full quarter of an hour: so an hour of rain
 * begins and ends with a step, whenever the rider leaves.
 *
 * @param {Way & { stepMinutes?: number }} way
 * @returns {Step[]} none for a day without a ride
 */
export function stepsOf({ schedule, route, sinceMinute = -Infinity, stepMinutes = STEP_MINUTES }) {
  const { parts } = schedule;
  if (parts.length === 0) return [];
  const positionAt = positionsOn(route);
  const endMinute = parts[parts.length - 1].toMinute;
  const steps = [];
  let fromMinute = parts[0].fromMinute;
  while (fromMinute < endMinute) {
    const nextFull = (Math.floor(fromMinute / stepMinutes) + 1) * stepMinutes;
    const toMinute = Math.min(nextFull, endMinute);
    if (toMinute > sinceMinute) {
      const [fromKm, toKm] = [kmAt(schedule, fromMinute), kmAt(schedule, toMinute)];
      steps.push({ fromMinute, toMinute, fromKm, toKm, place: positionAt(fromKm) });
    }
    fromMinute = toMinute;
  }
  return steps;
}

/** When the rider first gets this far. @param {{ parts: Part[] }} schedule with a ride @param {number} km at most its length */
export function minuteAtKm({ parts }, km) {
  const { fromMinute, toMinute, fromKm, toKm } =
    parts.find((part) => km <= part.toKm) ?? parts[parts.length - 1];
  if (toKm === fromKm) return fromMinute;
  return fromMinute + ((toMinute - fromMinute) * (km - fromKm)) / (toKm - fromKm);
}
