// @ts-check

import { dayOfRide } from './searchDates.js';

/** @typedef {import('./lookBack.js').Ride} Ride */
/** @typedef {{ years: number, tourIds: string[] }} YearsAgo */

const LEAP_DAY = '02-29';

/** A leap day is remembered the day before where there is none. @param {string} today */
function daysRemembered(today) {
  const [year, day] = [Number(today.slice(0, 4)), today.slice(5)];
  const hasLeapDay = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
  return day === '02-28' && !hasLeapDay ? [day, LEAP_DAY] : [day];
}

/**
 * The rides of this day in earlier years, the latest year first; `today` 'YYYY-MM-DD' where the rider is.
 *
 * @type {(known: { tours: Ride[], today: string }) => YearsAgo[]}
 */
export function onThisDay({ tours, today }) {
  const days = daysRemembered(today);
  const rides = tours
    .flatMap(({ id, createdAt }) =>
      dayOfRide(createdAt).map(({ year, month, day }) => ({
        id,
        createdAt,
        years: Number(today.slice(0, 4)) - year,
        day: [month, day].map((part) => String(part).padStart(2, '0')).join('-'),
      })),
    )
    .filter(({ years, day }) => years > 0 && days.includes(day))
    .sort((one, other) => one.createdAt.localeCompare(other.createdAt));
  return [...new Set(rides.map(({ years }) => years))]
    .map((years) => ({
      years,
      tourIds: rides.filter((ride) => ride.years === years).map(({ id }) => id),
    }))
    .reverse();
}
