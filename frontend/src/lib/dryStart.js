// @ts-check

import { LAST_NEAR_DAY } from './forecastReach.js';

/** @typedef {{ isDry: boolean, isDangerous: boolean, isKnown: boolean }} Look of a ride on a day; one that is not known is not dry either */

const SHIFTS = [-3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7];
/** Today is under way. */
const FIRST_START = 1;

/** @type {{ none: true }} */
const NONE = { none: true };

/**
 * Whether the whole trip looks drier a few days earlier or later. Of equals the nearest start wins, and
 * the later of two that are equally near.
 *
 * @param {{
 *   startsIn: number, dayCount: number, lookOf: (index: number, day: number) => Look | undefined,
 *   shifts?: number[],
 * }} trip `startsIn` and `day` count from today; `lookOf` answers for the ride of the trip's day
 *   `index` on that day, nothing for a day of rest
 * @returns {{ shift: number, count: number } | { none: true }} `count` more days look dry
 */
export function dryStart({ startsIn, dayCount, lookOf, shifts = SHIFTS }) {
  const isNear = (/** @type {number} */ start) => start + dayCount - 1 <= LAST_NEAR_DAY;
  const countAt = (/** @type {number} */ start) => {
    const looks = Array.from({ length: dayCount }, (_, index) => lookOf(index, start + index));
    return {
      isKnown: looks.every((look) => look?.isKnown ?? true),
      dry: looks.filter((look) => look?.isDry).length,
      dangerous: looks.filter((look) => look?.isDangerous).length,
    };
  };
  if (startsIn < 0 || !isNear(startsIn)) return NONE;
  const planned = countAt(startsIn);
  if (!planned.isKnown) return NONE;
  const [best] = shifts
    .filter((shift) => startsIn + shift >= FIRST_START && isNear(startsIn + shift))
    .map((shift) => ({ shift, ...countAt(startsIn + shift) }))
    .filter(({ dry, dangerous }) => dry > planned.dry && dangerous <= planned.dangerous)
    .sort((a, b) => b.dry - a.dry || Math.abs(a.shift) - Math.abs(b.shift) || b.shift - a.shift);
  return best ? { shift: best.shift, count: best.dry - planned.dry } : NONE;
}
