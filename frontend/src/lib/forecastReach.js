// @ts-check

import { addDays, daysBetween } from './localDates.js';

/** The last day anybody forecasts, counted from today. */
const LAST_DAY = 15;
/** The last one whose hours are worth a word; what comes after it is a trend. */
export const LAST_NEAR_DAY = 7;

/**
 * What can be said of the weather on a day, dates as 'YYYY-MM-DD'.
 *
 * @param {{ date: string, today: string }} day
 * @returns {'past' | 'near' | 'trend' | 'far'} `trend` without anything about hours
 */
export function reachOf({ date, today }) {
  const ahead = daysBetween(today, date);
  if (ahead < 0) return 'past';
  if (ahead <= LAST_NEAR_DAY) return 'near';
  return ahead <= LAST_DAY ? 'trend' : 'far';
}

/** From when on there is a forecast for this day. @param {string} date */
export const forecastFrom = (date) => addDays(date, -LAST_DAY);
