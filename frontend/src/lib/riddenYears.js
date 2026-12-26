// @ts-check

import { dayOfRide } from './searchDates.js';

/** @typedef {{ createdAt: string, distance?: number | null }} Ride */
/** @typedef {{ year: number, count: number, km: number }} RiddenYear */

/** @param {{ distance?: number | null }[]} rides */
const kilometres = (rides) => rides.reduce((sum, { distance }) => sum + (distance ?? 0), 0);

/** With the day each began, but for those without one. @param {Ride[]} tours */
const datedRides = (tours) =>
  tours.flatMap(({ createdAt, distance }) =>
    dayOfRide(createdAt).map((day) => ({ ...day, distance })),
  );

/**
 * The years with rides, for their cards, the latest first.
 *
 * @type {(tours: Ride[]) => RiddenYear[]}
 */
export function riddenYears(tours) {
  const rides = datedRides(tours);
  return [...new Set(rides.map(({ year }) => year))]
    .sort((one, other) => other - one)
    .map((year) => {
      const ofYear = rides.filter((ride) => ride.year === year);
      return { year, count: ofYear.length, km: kilometres(ofYear) };
    });
}

/** @typedef {{ month: number, km: number, beforeKm: number }} RiddenMonth `month` from 1 */

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

/**
 * A year beside the one before it. While it runs, only the same days of the year before count, and its
 * months end with the present one.
 *
 * @param {{ tours: Ride[], year: number, today: string }} asked `today` 'YYYY-MM-DD' where the rider is
 * @returns {{ isRunning: boolean, km: number, before: { year: number, km: number }, months: RiddenMonth[] }}
 */
export function besideYearBefore({ tours, year, today }) {
  const [thisYear, thisMonth, thisDay] = today.split('-').map(Number);
  const isRunning = year === thisYear;
  const rides = datedRides(tours);
  const own = rides.filter((ride) => ride.year === year);
  const before = rides.filter((ride) => ride.year === year - 1);
  const isByToday = (/** @type {{ month: number, day: number }} */ { month, day }) =>
    month < thisMonth || (month === thisMonth && day <= thisDay);
  const inMonth = (/** @type {typeof rides} */ all, /** @type {number} */ month) =>
    kilometres(all.filter((ride) => ride.month === month));
  return {
    isRunning,
    km: kilometres(own),
    before: { year: year - 1, km: kilometres(isRunning ? before.filter(isByToday) : before) },
    months: (isRunning ? MONTHS.slice(0, thisMonth) : MONTHS).map((month) => ({
      month,
      km: inMonth(own, month),
      beforeKm: inMonth(before, month),
    })),
  };
}
