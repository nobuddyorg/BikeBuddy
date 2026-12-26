// @ts-check
'use strict';

/** @typedef {{ lat: number, lon: number }} Position */
/** @typedef {{ distanceKm: number, durationSeconds: number }} Figures of a route */
/**
 * What CheckClosures answers; without a detour there is no way round. `closed: false` says only that
 * nothing is known to be closed, and is never shown as "open"; `unchecked` that not even that is known.
 *
 * @typedef {{ closed: false, unchecked?: true } | { closed: true, at: Position, detourKm?: number, detourSeconds?: number }} ClosureAnswer
 */

/** @type {ClosureAnswer} nothing could be compared for the road of this day */
const NOT_CHECKED = Object.freeze({ closed: false, unchecked: true });

/** Less than this is another choice between two roads, not a closed one. */
const DETOUR_KM = 5;
const DETOUR_SHARE = 0.1;

const inTenths = (/** @type {number} */ km) => Number(km.toFixed(1));

/**
 * Compares the same day asked twice: without a time, and at the time the rider is there.
 *
 * @param {{ always: Figures, then?: Figures, at: Position }} routes no `then` where no way was found at
 *   that time; `at` is a place on the road that is closed, for the day's `avoid`
 * @returns {ClosureAnswer}
 */
function closureAnswer({ always, then, at }) {
  if (!then) return { closed: true, at };
  const detourKm = then.distanceKm - always.distanceKm;
  if (detourKm <= DETOUR_KM && detourKm <= always.distanceKm * DETOUR_SHARE) {
    return { closed: false };
  }
  return {
    closed: true,
    at,
    detourKm: inTenths(detourKm),
    detourSeconds: then.durationSeconds - always.durationSeconds,
  };
}

module.exports = { NOT_CHECKED, closureAnswer };
