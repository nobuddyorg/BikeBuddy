// @ts-check

import { activeDays } from './tripDays.js';

/** @typedef {{ plannedSeconds: number, riddenSeconds: number }} RiddenDay a day whose ride followed its plan: `plannedSeconds` on the road and at its stops, `riddenSeconds` from start to end, so with all pauses */
/** @typedef {{ share: number, days: number }} Pace how much longer than that this rider needs: `share` 0.2 for 20 % longer, over this many days; none while too few say so */
/** @typedef {{ id: string, createdAt: string, distance?: number, durationSeconds?: number | null }} Ride */

/** Fewer say nothing of what is usual. */
export const ENOUGH_DAYS = 5;
/** Beside a ride that went elsewhere, or was cut short, a plan says nothing. */
const SAME_LENGTH = { least: 0.85, most: 1.2 };
/** A recording that ran on overnight, or that began long after the start. */
const LIKELY_TIME = { least: 0.6, most: 2.5 };
const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;

/** The pause of a day (`breakMinutes`) comes after so many minutes of riding. */
const RIDING_MINUTES = 120;
const PAUSE_STEP = 5;

/** @param {number} value @param {{ least: number, most: number }} range */
const isWithin = (value, { least, most }) => value >= least && value <= most;

/** From the first start to the last end, 0 where one ride does not say. @param {Ride[]} rides */
function secondsOf(rides) {
  const times = rides.map(({ createdAt, durationSeconds }) => {
    const start = Date.parse(createdAt) / MS_PER_SECOND;
    return { start, end: durationSeconds ? start + durationSeconds : NaN };
  });
  const seconds =
    Math.max(...times.map(({ end }) => end)) - Math.min(...times.map(({ start }) => start));
  return seconds || 0;
}

/**
 * What the days of a trip that were ridden as planned say of the time this rider needs.
 *
 * @param {{
 *   trip: import('./tripDays.js').Trip, routes: Map<string, import('./tripRoutes.js').DayRoute>, tours: Ride[],
 * }} known
 * @returns {RiddenDay[]}
 */
export function daysAsPlanned({ trip, routes, tours }) {
  return activeDays(trip).flatMap(({ id, tourIds, stops }) => {
    const route = routes.get(id)?.route;
    if (!route) return [];
    const rides = tours.filter((tour) => tourIds?.includes(tour.id));
    const km = rides.reduce((/** @type {number} */ sum, { distance = 0 }) => sum + distance, 0);
    const visitMinutes = stops.reduce(
      (/** @type {number} */ sum, { visitMinutes: minutes = 0 }) => sum + minutes,
      0,
    );
    const plannedSeconds = route.durationSeconds + visitMinutes * SECONDS_PER_MINUTE;
    const riddenSeconds = secondsOf(rides);
    const isAsPlanned =
      isWithin(km / route.distanceKm, SAME_LENGTH) &&
      isWithin(riddenSeconds / plannedSeconds, LIKELY_TIME);
    return isAsPlanned ? [{ plannedSeconds, riddenSeconds }] : [];
  });
}

/**
 * How much longer this rider needs than the road and the stops take, on the day in the middle of all: one
 * long lunch changes nothing. `share` is 0 while there is nothing to say.
 *
 * @type {(days: RiddenDay[]) => Pace}
 */
export function riderPace(days) {
  if (days.length < ENOUGH_DAYS) return { share: 0, days: 0 };
  const shares = days
    .map(({ plannedSeconds, riddenSeconds }) => riddenSeconds / plannedSeconds - 1)
    .sort((one, other) => one - other);
  const [below, above] = [Math.floor, Math.ceil].map(
    (round) => shares[round((days.length - 1) / 2)],
  );
  return { share: (below + above) / 2, days: days.length };
}

/**
 * What to offer for a day with these pauses: how much longer than so planned the rider will need, and the
 * pauses that make up for it. Taken over, there is nothing more to offer.
 *
 * @param {Pace} pace @param {number} breakMinutes per two hours of riding
 * @returns {(Pace & { breakMinutes: number }) | undefined}
 */
export function offerOfPace({ share, days }, breakMinutes) {
  if (days === 0) return undefined;
  const wanted = Math.round((share * RIDING_MINUTES) / PAUSE_STEP) * PAUSE_STEP;
  const possible = Math.min(RIDING_MINUTES, Math.max(0, wanted));
  if (Math.abs(possible - breakMinutes) < PAUSE_STEP) return undefined;
  const planned = 1 + breakMinutes / RIDING_MINUTES;
  return { share: (1 + share) / planned - 1, days, breakMinutes: possible };
}
