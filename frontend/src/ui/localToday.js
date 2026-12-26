import { dateOf } from '../lib/localDates.js';

/** The date where the rider is, 'YYYY-MM-DD'. */
export function localToday() {
  const now = new Date();
  return dateOf({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() });
}
