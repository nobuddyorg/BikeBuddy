// @ts-check

// Calendar days as text, 'YYYY-MM-DD', wherever the rider is: UTC only serves as a calendar without
// a change to summer time.

const MS_PER_DAY = 86_400_000;

const dayNumber = (/** @type {string} */ date) => Date.parse(`${date}T00:00:00Z`) / MS_PER_DAY;
const dateOfDay = (/** @type {number} */ day) =>
  new Date(day * MS_PER_DAY).toISOString().slice(0, 10);

/** @param {string} date @param {number} count */
export const addDays = (date, count) => dateOfDay(dayNumber(date) + count);

/** @param {string} from @param {string} to */
export const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);

/** A day there is, from 2000 to 2100, as the API takes it. @param {unknown} date */
export const isDate = (date) =>
  Number.isFinite(dayNumber(/** @type {string} */ (date))) &&
  addDays(/** @type {string} */ (date), 0) === date &&
  date >= '2000-01-01' &&
  date <= '2100-12-31';

/** '' for a day there is not. @param {{ year: number, month: number, day: number }} parts */
export function dateOf({ year, month, day }) {
  const date = [year, month, day].map((part) => String(part).padStart(2, '0')).join('-');
  return isDate(date) ? date : '';
}
