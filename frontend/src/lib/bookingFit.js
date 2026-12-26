// @ts-check

/** @typedef {import('./tripDays.js').Stay} Stay */
/** @typedef {import('./tripDays.js').Run} Run */

const DAY_MINUTES = 24 * 60;
const NOON = DAY_MINUTES / 2;
const TIGHT_MINUTES = 30;

/**
 * Whether a booking is for the nights the trip has at its stay.
 *
 * @param {{ stay: Stay, runs: Run[] }} night `runs` as nightsAt answers them
 * @returns {{ kind: 'fits' | 'notBooked' | 'unused' | 'unknown' }
 *   | { kind: 'otherDate', bookedFrom: string, arrives: string }
 *   | { kind: 'tooFewNights' | 'tooManyNights', booked: number, needed: number }}
 */
export function bookingFit({ stay, runs }) {
  const { status, bookedFrom, bookedNights: booked } = stay;
  if (status !== 'booked') return { kind: 'notBooked' };
  const own = runs.filter(({ stayId }) => stayId === stay.id);
  if (own.length === 0) return { kind: 'unused' };
  const { arrives, nights: needed } = own.find((run) => run.arrives === bookedFrom) ?? own[0];
  if (!bookedFrom || !booked || !arrives) return { kind: 'unknown' };
  if (arrives !== bookedFrom) return { kind: 'otherDate', bookedFrom, arrives };
  if (booked < needed) return { kind: 'tooFewNights', booked, needed };
  if (booked > needed) return { kind: 'tooManyNights', booked, needed };
  return { kind: 'fits' };
}

/** An end after midnight: not behind the start, or in the small hours where no start is known. @param {number} untilMinute @param {number} [fromMinute] */
export function lastMinute(untilMinute, fromMinute) {
  const isNextDay = fromMinute === undefined ? untilMinute < NOON : untilMinute <= fromMinute;
  return isNextDay ? untilMinute + DAY_MINUTES : untilMinute;
}

/**
 * Whether the rider arrives while the hotel checks in. All in minutes after the midnight before the
 * arrival; one after the next midnight passes 1440.
 *
 * @param {{ arriveMinute: number, fromMinute?: number, untilMinute?: number }} arrival
 * @returns {{ kind: 'early' | 'fits' | 'tight' | 'late' | 'unknown', minutes: number }} how many too
 *   early or too late, or how many are left; 0 where no end is known
 */
export function checkInFit({ arriveMinute, fromMinute, untilMinute }) {
  if (fromMinute === undefined && untilMinute === undefined) return { kind: 'unknown', minutes: 0 };
  const early = (fromMinute ?? 0) - arriveMinute;
  if (early > 0) return { kind: 'early', minutes: early };
  if (untilMinute === undefined) return { kind: 'fits', minutes: 0 };
  const left = lastMinute(untilMinute, fromMinute) - arriveMinute;
  if (left < 0) return { kind: 'late', minutes: -left };
  return { kind: left < TIGHT_MINUTES ? 'tight' : 'fits', minutes: left };
}
