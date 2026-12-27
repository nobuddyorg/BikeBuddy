// @ts-check

/** @typedef {import('./routeSection.js').Point} Point */

/** Discs are squares: they touch once they are this far apart to one side. */
const gap = (/** @type {Point} */ one, /** @type {Point} */ other) =>
  Math.max(Math.abs(one.x - other.x), Math.abs(one.y - other.y));

// Where along a line its disc may stand, the best place first.
const SHARES = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9];

const distance = (/** @type {Point} */ one, /** @type {Point} */ other) =>
  Math.hypot(one.x - other.x, one.y - other.y);

/** @typedef {{ from: Point, to: Point, before: number, length: number }} Step with the way gone before it */

/** @param {Point[][]} parts @returns {Step[]} */
function stepsOf(parts) {
  let before = 0;
  return parts.flatMap((part) =>
    part.slice(1).map((to, index) => {
      const step = { from: part[index], to, before, length: distance(part[index], to) };
      before += step.length;
      return step;
    }),
  );
}

/** The point after this much of the way. @param {Step[]} steps @param {number} way */
function pointAfter(steps, way) {
  const isReached = (/** @type {Step} */ { before, length }) => before + length >= way;
  const { from, to, before, length } = /** @type {Step} */ (steps.find(isReached));
  // A line that never left its place has no length.
  const share = length && (way - before) / length;
  return { x: from.x + share * (to.x - from.x), y: from.y + share * (to.y - from.y) };
}

/** Points at each of SHARES of the way; none on a line without one. @param {Point[][]} parts */
function placesOn(parts) {
  const steps = stepsOf(parts);
  const way = steps.reduce((sum, { length }) => sum + length, 0);
  return steps.length > 0 ? SHARES.map((share) => pointAfter(steps, share * way)) : [];
}

/**
 * One disc on each line, none over another. If there is no room for one of them there are none: some
 * numbers without the others only raise the question where those are.
 *
 * @template {{ parts: Point[][] }} L
 * @param {{ lines: L[], diameter: number }} drawing `lines` as shareLayout scales them
 * @returns {{ line: L, centre: Point }[]}
 */
export function discsOn({ lines, diameter }) {
  /** @type {{ line: L, centre: Point }[]} */
  const discs = [];
  for (const line of lines) {
    const places = placesOn(line.parts);
    const centre = places.find((place) =>
      discs.every((disc) => gap(disc.centre, place) >= diameter),
    );
    if (centre) discs.push({ line, centre });
    else if (places.length > 0) return [];
  }
  return discs;
}
