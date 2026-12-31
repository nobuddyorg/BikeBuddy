// @ts-check

/** @typedef {import('./hideHome.js').LatLon} LatLon */
/** @typedef {{ turn: number, scale: number, left: number, top: number }} Transform where the lines' plane lands on the map */

const RADIANS = Math.PI / 180;
const DEGREES = 180 / Math.PI;
// A grid line about this far from the next: nearer would crowd the ride, farther would leave the
// ground bare.
const GAP_PX = 128;
// A point every few pixels, so that a hidden home cuts a hole into a line instead of erasing it.
const POINT_PX = 4;

/** How far east of the turned counting's zero a place of the map lies, in degrees. */
const usedOf = ({ x, transform: { left, scale } }) => (x - left) / (scale * RADIANS);

/** Back from the turned counting to degrees east of Greenwich, as the lines carry them. */
const longitudeOf = (used, turn) => (used > 180 ? used - turn : used);

/** The parallel a place of the map lies on. */
const latitudeOf = ({ y, transform: { top, scale } }) =>
  Math.atan(Math.sinh((top - y) / scale)) * DEGREES;

/** Evenly spread places along a line, as many as its pixels ask for. */
const along = (from, to, spanPx) => {
  const pieces = Math.ceil(spanPx / POINT_PX);
  return Array.from({ length: pieces + 1 }, (_, index) => from + ((to - from) * index) / pieces);
};

/**
 * The parallels and meridians of the map's rectangle, whole powers of two of a degree apart, each
 * with a point every few pixels. They hang on the same projection as the lines, so that each stays
 * where the map itself would draw it.
 *
 * @param {{ map: import('./shareLayout.js').Rectangle, transform: Transform }} placed
 * @returns {{ id: string, parts: LatLon[][] }[]}
 */
export function graticuleLines({ map, transform }) {
  const { scale, turn } = transform;
  // Without lines nothing gives the map its place, and none of the grid either.
  if (scale <= 0) return [];
  const step = 2 ** Math.ceil(Math.log2(GAP_PX / (scale * RADIANS)));
  // All round the world only once: the turned way counts from zero, the usual way from -180.
  const [least, most] = turn === 360 ? [0, 360] : [-180, 180];
  const west = Math.max(usedOf({ x: map.x, transform }), least);
  const east = Math.min(usedOf({ x: map.x + map.width, transform }), most);
  const south = latitudeOf({ y: map.y + map.height, transform });
  const north = latitudeOf({ y: map.y, transform });
  /** @type {{ id: string, parts: LatLon[][] }[]} */
  const grid = [];
  for (let used = Math.ceil(west / step) * step; used <= east; used += step) {
    grid.push({
      id: 'grid',
      parts: [
        along(map.y, map.y + map.height, map.height).map(
          (y) => /** @type {LatLon} */ ([latitudeOf({ y, transform }), longitudeOf(used, turn)]),
        ),
      ],
    });
  }
  for (let lat = Math.ceil(south / step) * step; lat <= north; lat += step) {
    grid.push({
      id: 'grid',
      parts: [
        along(west, east, map.width).map(
          (used) => /** @type {LatLon} */ ([lat, longitudeOf(used, turn)]),
        ),
      ],
    });
  }
  return grid;
}
