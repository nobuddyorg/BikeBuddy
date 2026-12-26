// @ts-check

/** @typedef {import('./routeSection.js').Point} Point */

// Where on a line its number may stand, best first, as shares of its length.
const SHARES = [0.5, 0.36, 0.64, 0.24, 0.76, 0.12, 0.88];

/** @param {Point} one @param {Point} other */
const distance = (one, other) => Math.hypot(one.x - other.x, one.y - other.y);

/** How far along the part each of its points lies. @param {Point[]} part */
function milestones(part) {
  let travelled = 0;
  return part.map((point, index) => {
    travelled += distance(point, part[Math.max(0, index - 1)]);
    return travelled;
  });
}

/** @param {{ part: Point[], miles: number[], mile: number }} wanted @returns {Point} */
function pointAtMile({ part, miles, mile }) {
  const index = miles.findIndex((reached) => reached >= mile);
  const [from, to] = [part[Math.max(0, index - 1)], part[index]];
  const length = distance(from, to);
  const share = length && (mile - miles[Math.max(0, index - 1)]) / length;
  return { x: from.x + share * (to.x - from.x), y: from.y + share * (to.y - from.y) };
}

/**
 * The places for a line's number, best first, all on its longest part: a short one may be a stop at
 * a pass. None without a line.
 *
 * @param {Point[][]} parts
 * @returns {Point[]}
 */
export function discSpots(parts) {
  const measured = parts
    .filter((part) => part.length > 1)
    .map((part) => ({ part, miles: milestones(part) }))
    .map((line) => ({ ...line, length: line.miles[line.miles.length - 1] }));
  const longest = measured.reduce(
    (best, line) => (line.length > best.length ? line : best),
    measured[0],
  );
  if (!longest) return [];
  return SHARES.map((share) => pointAtMile({ ...longest, mile: share * longest.length }));
}

/** @param {Point} spot @param {Point[]} taken */
const roomAround = (spot, taken) =>
  taken.reduce((least, other) => Math.min(least, distance(spot, other)), Infinity);

/** The first place with enough room around it, else the one with the most. @param {Point[]} candidates @param {{ taken: Point[], room: number }} around */
function roomiest(candidates, { taken, room }) {
  const rooms = candidates.map((spot) => roomAround(spot, taken));
  const most = Math.max(...rooms);
  return { place: candidates[rooms.findIndex((space) => space >= Math.min(room, most))], most };
}

/**
 * One place for each line, so that no number hides another where that can be helped: the first with
 * enough room, else the one with the most. Crowded is a number that would be half hidden even there.
 *
 * @param {{ spots: Point[][], room: number, keepFree?: Point[] }} lines `room` between two numbers, in
 *   the unit of the spots; `keepFree` are places that a number covers only where it finds no other
 * @returns {{ place: Point, isCrowded: boolean }[]}
 */
export function spreadDiscs({ spots, room, keepFree = [] }) {
  /** @type {Point[]} */
  const taken = [];
  return spots.map((candidates) => {
    const clear = roomiest(candidates, { taken: [...taken, ...keepFree], room });
    const { place, most } = clear.most < room / 2 ? roomiest(candidates, { taken, room }) : clear;
    const isCrowded = most < room / 2;
    if (!isCrowded) taken.push(place);
    return { place, isCrowded };
  });
}

/**
 * Which of these spots, the first ones first, have less room than that around them.
 *
 * @param {{ spots: Point[], taken: Point[], room: number }} marks `taken` is there in any case
 * @returns {boolean[]}
 */
export function crowdedSpots({ spots, taken, room }) {
  const shown = [...taken];
  return spots.map((spot) => {
    const isCrowded = roomAround(spot, shown) < room;
    if (!isCrowded) shown.push(spot);
    return isCrowded;
  });
}
