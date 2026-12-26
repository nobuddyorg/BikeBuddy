// Names for places that were tapped, or come from a file.
import { askInTurn } from '../lib/askInTurn.js';
import { pause } from './dialogTalk.js';
import { lookUpPlaces } from './plannerRequests.js';

const LOOKUP_REST_MS = 30_000;

/**
 * What a place is called, by its position: asked for one after the other, and '' until it is known.
 * One that is asked for again is not looked up again.
 */
export function createPlaceNames() {
  const names = new Map();
  const keyOf = ({ lat, lon }) => `${lat},${lon}`;
  let wanted = [];
  let asking = Promise.resolve();

  const missing = (places) => places.filter((place) => !names.has(keyOf(place)));

  /** @param {{ lat: number, lon: number }[]} places in place of those wanted before */
  function want(places) {
    wanted = places;
    asking = asking.then(() =>
      askInTurn(missing(places), {
        ask: ({ lat, lon }) => lookUpPlaces({ at: { lat, lon } }),
        learn: (place, { places: [found] }) => names.set(keyOf(place), found?.name ?? ''),
        pause,
        restMs: LOOKUP_REST_MS,
        isWanted: () => wanted === places,
      }),
    );
  }

  return {
    want,
    nameOf: (place) => names.get(keyOf(place)) ?? '',
    /** Resolves once all are known, or after this time without them. @param {number} longestMs */
    settled: (longestMs) => Promise.race([asking, pause(longestMs)]),
  };
}
