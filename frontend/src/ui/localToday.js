import { dateOf } from '../lib/localDates.js';

/** The date where the rider is, 'YYYY-MM-DD'. */
export function localToday() {
  const now = new Date();
  return dateOf({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() });
}

/** The rider's clock in minutes after midnight. @param {Date} [time] */
export const minuteOfDay = (time = new Date()) => time.getHours() * 60 + time.getMinutes();

/**
 * How many minutes the rider's clock is ahead of UTC, which is that of the trip nearly everywhere in
 * Europe. @param {string} date
 */
export const utcOffsetOn = (date) => -new Date(`${date}T12:00`).getTimezoneOffset();
