// @ts-check
// How much of a phone's screen the map takes above a list: what a drag, a tap and the arrow keys choose.

/** @typedef {'small' | 'normal' | 'large'} MapSize */

/** @type {MapSize[]} */
export const MAP_SIZES = ['small', 'normal', 'large'];

/** @param {unknown} stored @returns {MapSize} */
export const asMapSize = (stored) => MAP_SIZES.find((size) => size === stored) ?? 'normal';

/** What a tap chooses: each in turn. @param {MapSize} size @returns {MapSize} */
export const nextMapSize = (size) => MAP_SIZES[(MAP_SIZES.indexOf(size) + 1) % MAP_SIZES.length];

/**
 * The lower edge moves as the arrow points.
 *
 * @param {MapSize} size @param {string} key as a keyboard event names it
 * @returns {MapSize | undefined} none for a key that means nothing here
 */
export function mapSizeAfterKey(size, key) {
  const last = MAP_SIZES.length - 1;
  const at = MAP_SIZES.indexOf(size);
  const places = new Map([
    ['ArrowUp', Math.max(0, at - 1)],
    ['ArrowDown', Math.min(last, at + 1)],
    ['Home', 0],
    ['End', last],
  ]);
  const place = places.get(key);
  return place === undefined ? undefined : MAP_SIZES[place];
}

/**
 * Where a drag snaps to.
 *
 * @param {number} height @param {Record<MapSize, number>} heights of each size, in the same unit
 * @returns {MapSize}
 */
export function nearestMapSize(height, heights) {
  const distance = (/** @type {MapSize} */ size) => Math.abs(heights[size] - height);
  return MAP_SIZES.reduce(
    (nearest, size) => (distance(size) < distance(nearest) ? size : nearest),
    MAP_SIZES[0],
  );
}
