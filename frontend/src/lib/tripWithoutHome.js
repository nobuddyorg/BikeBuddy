// @ts-check

import { distanceKm } from './earthDistance.js';
import { hideHome } from './hideHome.js';

/** @typedef {{ lat: number, lon: number }} Position */
/** @typedef {{ homes: Position[], radiusKm: number, shift: number }} Hiding as for hideHome */
/** @typedef {{ lineId: string, points: [number, number][], heights: number[] }} Line */

/**
 * The line without its points near home; none if hardly any are left.
 *
 * @param {Line} line @param {Hiding} hiding @returns {Line[]}
 */
export function lineWithoutHome({ lineId, points, heights }, { homes, radiusKm, shift }) {
  const { lines } = hideHome({
    lines: [{ id: lineId, parts: [points] }],
    homes,
    radiusKm,
    shift,
  });
  const shown = new Set(lines[0].parts.flat());
  const isShown = (/** @type {unknown} */ _, /** @type {number} */ index) =>
    shown.has(points[index]);
  return shown.size < 2
    ? []
    : [{ lineId, points: points.filter(isShown), heights: heights.filter(isShown) }];
}

/** Only good for comparing: a day without a plan B counts as one more. @param {Record<string, any>} trip */
const countParts = ({ days, stays, ideas }) =>
  [stays, ideas, ...days.flatMap(({ stops, planB }) => [stops, planB?.stops])].flat().length;

/**
 * A trip for someone else without its start and without what lies near it: that would tell where the
 * rider lives. A night there becomes a night at the start.
 *
 * @param {Record<string, any>} trip
 * @param {Hiding} hiding
 */
export function tripWithoutHome(trip, { homes, radiusKm }) {
  /** An idea may have no position. @param {any} item */
  const isShown = (item) =>
    item.lat === undefined || homes.every((home) => distanceKm(home, item) > radiusKm);
  const stays = trip.stays.filter(isShown);
  const isAtHome = (/** @type {any} */ end) =>
    end.kind === 'stay' ? !stays.some(({ id }) => id === end.stayId) : !isShown(end);
  const roads = (/** @type {any} */ { stops, avoid, ...others }) => ({
    ...others,
    stops: stops.filter(isShown),
    ...(avoid?.some(isShown) && { avoid: avoid.filter(isShown) }),
  });
  const shown = {
    ...trip,
    start: undefined,
    days: trip.days.map((/** @type {any} */ day) => ({
      ...roads(day),
      ...(day.planB && { planB: roads(day.planB) }),
      end: isAtHome(day.end) ? { kind: 'start' } : day.end,
    })),
    stays: stays.map((/** @type {any} */ { alternativeTo, wakeUpAt, ...stay }) => ({
      ...stay,
      ...(stays.some(({ id }) => id === alternativeTo) && { alternativeTo }),
      ...(wakeUpAt && isShown(wakeUpAt) && { wakeUpAt }),
    })),
    ideas: trip.ideas.filter(isShown),
  };
  return { trip: shown, hiddenCount: countParts(trip) - countParts(shown) };
}
