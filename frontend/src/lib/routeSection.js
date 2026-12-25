// @ts-check

/** @typedef {{ x: number, y: number }} Point on the screen */

const distance = (/** @type {Point} */ one, /** @type {Point} */ other) =>
  Math.hypot(one.x - other.x, one.y - other.y);

/** @param {Point} point @param {Point} from @param {Point} to */
export function distanceToSegment(point, from, to) {
  const along = { x: to.x - from.x, y: to.y - from.y };
  const squared = along.x ** 2 + along.y ** 2;
  // Two equal points of the line have no direction.
  const share = squared && ((point.x - from.x) * along.x + (point.y - from.y) * along.y) / squared;
  const nearest = Math.min(1, Math.max(0, share));
  return distance(point, { x: from.x + nearest * along.x, y: from.y + nearest * along.y });
}

const indexOfLowest = (/** @type {number[]} */ values) => values.indexOf(Math.min(...values));

/** Where the line passes each stop, in the order of the ride: the way home may pass one again. */
function passings(/** @type {Point[]} */ line, /** @type {Point[]} */ stops) {
  let reached = 0;
  return stops.map((stop) => {
    reached += indexOfLowest(line.slice(reached).map((point) => distance(point, stop)));
    return reached;
  });
}

/**
 * The place in the list for a stop set at `tap`: on the line, between the stops it lies between;
 * elsewhere last.
 *
 * @param {{ line: Point[], stops: Point[], tap: Point, tolerancePx: number }} route
 */
export function insertionIndex({ line, stops, tap, tolerancePx }) {
  const distances = line.slice(1).map((point, index) => distanceToSegment(tap, line[index], point));
  const section = indexOfLowest(distances);
  if (section === -1 || distances[section] > tolerancePx) return stops.length;
  return passings(line, stops).filter((passing) => passing <= section).length;
}
