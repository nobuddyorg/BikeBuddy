// @ts-check

import { checkInFit } from './bookingFit.js';

/** @typedef {import('./daySchedule.js').Checkpoint} Checkpoint */
/**
 * @typedef {{ kind: 'afterCheckIn' | 'afterSunset', minutes: number } | { kind: 'long', seconds: number }
 *   | { kind: 'uneven', seconds: number, medianSeconds: number }} Load
 */

const SECONDS_PER_HOUR = 3600;
const UNEVEN_SHARE = 1.5;
/** A short day may be as uneven as it likes. */
const UNEVEN_SECONDS = 4 * SECONDS_PER_HOUR;

/** The riding time in the middle of all days with a route, 0 without any. @param {{ durationSeconds: number }[]} routes */
export function medianSeconds(routes) {
  const sorted = routes.map(({ durationSeconds }) => durationSeconds).sort((a, b) => a - b);
  const middle = sorted.length / 2;
  const [low = 0, high = 0] = [sorted[Math.ceil(middle) - 1], sorted[Math.floor(middle)]];
  return (low + high) / 2;
}

/**
 * What makes a day too much, the most serious first. Time decides, not kilometres.
 *
 * @param {{
 *   route: { durationSeconds: number }, schedule: { arrivals: number[] }, longDayHours: number,
 *   medianSeconds: number, sunsetMinute?: number,
 *   stay?: { checkInFromMinute?: number, checkInUntilMinute?: number },
 * }} day `stay` only on the day it is reached: who comes back from a loop has the key
 * @returns {Load[]}
 */
export function dayLoad({
  route,
  schedule,
  longDayHours,
  medianSeconds: median,
  sunsetMinute = Infinity,
  stay,
}) {
  const seconds = route.durationSeconds;
  const arriveMinute = schedule.arrivals[schedule.arrivals.length - 1];
  const checkIn = checkInFit({
    arriveMinute,
    fromMinute: stay?.checkInFromMinute,
    untilMinute: stay?.checkInUntilMinute,
  });
  /** @type {Load[]} */
  const loads = [];
  if (checkIn.kind === 'late') loads.push({ kind: 'afterCheckIn', minutes: checkIn.minutes });
  if (seconds >= longDayHours * SECONDS_PER_HOUR) loads.push({ kind: 'long', seconds });
  if (arriveMinute > sunsetMinute) {
    loads.push({ kind: 'afterSunset', minutes: arriveMinute - sunsetMinute });
  }
  if (seconds > UNEVEN_SHARE * median && seconds > UNEVEN_SECONDS) {
    loads.push({ kind: 'uneven', seconds, medianSeconds: median });
  }
  return loads;
}

/** Where a day is best split: the kilometre after so much riding, at most the end. @param {{ checkpoints: Checkpoint[] }} route @param {{ ridingMinutes: number }} wish */
export function splitPoint({ checkpoints }, { ridingMinutes }) {
  const seconds = ridingMinutes * 60;
  const next = checkpoints.findIndex((checkpoint) => checkpoint.seconds > seconds);
  if (next === -1) return checkpoints[checkpoints.length - 1].km;
  const [from, to] = [checkpoints[next - 1], checkpoints[next]];
  return from.km + ((to.km - from.km) * (seconds - from.seconds)) / (to.seconds - from.seconds);
}
