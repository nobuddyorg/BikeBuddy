// @ts-check
// How much of a phone's screen the map takes above a list: what a drag, a tap and the arrow keys choose.

/** @typedef {'small' | 'normal' | 'large'} MapSize */

/** @type {MapSize[]} */
export const MAP_SIZES = ['small', 'normal', 'large'];

/** What a map keeps while something lies on it that needs the height. @type {MapSize[]} */
export const TALL_SIZES = ['normal', 'large'];

/** Lower, a window has more use for the list. */
const LOW_WINDOW_PX = 600;

/** The one the rider chose; before that, one that fits the window. @param {{ stored: unknown, windowHeight: number }} start @returns {MapSize} */
export const startMapSize = ({ stored, windowHeight }) =>
  MAP_SIZES.find((size) => size === stored) ?? (windowHeight < LOW_WINDOW_PX ? 'small' : 'normal');

/** @typedef {{ size: MapSize, sizes: MapSize[] }} Choice the size now, and those there are */

/** What a tap chooses: each in turn. @param {Choice} choice @returns {MapSize} */
export const nextMapSize = ({ size, sizes }) => sizes[(sizes.indexOf(size) + 1) % sizes.length];

/**
 * The lower edge moves as the arrow points.
 *
 * @param {Choice} choice @param {string} key as a keyboard event names it
 * @returns {MapSize | undefined} none for a key that means nothing here
 */
export function mapSizeAfterKey({ size, sizes }, key) {
  const last = sizes.length - 1;
  const at = sizes.indexOf(size);
  return new Map([
    ['ArrowUp', sizes[Math.max(0, at - 1)]],
    ['ArrowDown', sizes[Math.min(last, at + 1)]],
    ['Home', sizes[0]],
    ['End', sizes[last]],
  ]).get(key);
}

/**
 * Where a drag snaps to.
 *
 * @param {number} height @param {[MapSize, number][]} heights of each size, in the same unit
 * @returns {MapSize}
 */
export function nearestMapSize(height, heights) {
  const distance = (/** @type {[MapSize, number]} */ [, own]) => Math.abs(own - height);
  const [size] = heights.reduce((nearest, other) =>
    distance(other) < distance(nearest) ? other : nearest,
  );
  return size;
}

/** Below the buttons at a map's top edge, and with room for a photo pin, which stands on its place. */
const BUTTONS_PX = 56;
const PINS_PX = 104;
export const FREE_PX = 20;
/** At either side, with half a number tile of the route beside them. */
const BUTTON_COLUMN_PX = 72;
/** Of a low map the line gets the greater part. */
const MOST_AT_TOP = 0.4;

/**
 * What stays free around a route on a phone's map. One that fits between the buttons goes up to the edge.
 *
 * @param {{ mapHeight: number, mapWidth: number, routeWidth: number, hasPins: boolean }} map `routeWidth`
 *   with no more than FREE_PX around the route
 */
export function roomAroundRoute({ mapHeight, mapWidth, routeWidth, hasPins }) {
  const mostAtTop = Math.max(BUTTONS_PX, MOST_AT_TOP * mapHeight);
  if (hasPins) return { top: Math.min(PINS_PX, mostAtTop), side: FREE_PX };
  const isBetweenButtons = routeWidth <= mapWidth - 2 * BUTTON_COLUMN_PX;
  return { top: isBetweenButtons ? FREE_PX : BUTTONS_PX, side: FREE_PX };
}
