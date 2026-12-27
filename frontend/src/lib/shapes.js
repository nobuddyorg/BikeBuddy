// @ts-check

// What data from outside is checked with.

/** @typedef {(value: any) => boolean} Check */

/** @param {number} most @param {number} [least] @returns {Check} */
export const text =
  (most, least = 0) =>
  (value) =>
    typeof value === 'string' && value.length <= most && value.trim().length >= least;
/** @param {number} least @param {number} most @returns {Check} */
export const number = (least, most) => (value) =>
  typeof value === 'number' && value >= least && value <= most;
/** @param {number} least @param {number} most @returns {Check} */
export const whole = (least, most) => (value) =>
  Number.isInteger(value) && number(least, most)(value);
/** @param {RegExp} pattern @returns {Check} */
export const written = (pattern) => (value) => typeof value === 'string' && pattern.test(value);
/** @param {unknown[]} values @returns {Check} */
export const oneOf =
  (...values) =>
  (value) =>
    values.includes(value);
/** @param {Check} check @param {number} most @param {number} [least] @returns {Check} */
export const list =
  (check, most, least = 0) =>
  (value) =>
    Array.isArray(value) && value.length >= least && value.length <= most && value.every(check);

/** Nothing but these fields. @param {Record<string, Check>} required @param {Record<string, Check>} [optional] @returns {Check} */
export function shape(required, optional = {}) {
  const checks = new Map(Object.entries({ ...optional, ...required }));
  return (value) =>
    typeof value === 'object' &&
    value !== null &&
    Object.keys(required).every((field) => Object.hasOwn(value, field)) &&
    Object.entries(value).every(([field, held]) => checks.get(field)?.(held) === true);
}
