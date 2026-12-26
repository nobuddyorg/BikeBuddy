import { dateOf } from '../lib/localDates.js';

/** The date of this time where the rider is, 'YYYY-MM-DD'. @param {Date} time */
export const localDate = (time) =>
  dateOf({ year: time.getFullYear(), month: time.getMonth() + 1, day: time.getDate() });

/** The date where the rider is, 'YYYY-MM-DD'. */
export const localToday = () => localDate(new Date());

/** The rider's clock in minutes after midnight. @param {Date} [time] */
export const minuteOfDay = (time = new Date()) => time.getHours() * 60 + time.getMinutes();

/**
 * How many minutes the rider's clock is ahead of UTC, which is that of the trip nearly everywhere in
 * Europe. @param {string} date
 */
export const utcOffsetOn = (date) => -new Date(`${date}T12:00`).getTimezoneOffset();
