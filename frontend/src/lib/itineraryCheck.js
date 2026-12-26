// @ts-check

import { placeChain } from './placeChain.js';

/** @typedef {{ name: string, lat: number, lon: number } & Record<string, any>} Place */
/**
 * @typedef {{ name: string, place?: Place, state: 'waiting' | 'found' | 'several' | 'missing' | 'chosen' | 'leftOut' }} Check
 *   `several`: the likeliest of places far apart, for the rider to look at
 */

/** What the rider decided on a name instead of a place. */
export const LEFT_OUT = 'leftOut';

/**
 * Where each name of a route is, as far as it is known.
 *
 * @param {string[]} names of all days in their order, with a name as often as it is ridden to
 * @param {{ found: Map<string, Place[]>, choices: Map<string, Place | typeof LEFT_OUT> }} known what the
 *   search answered for a name, and what the rider made of it; both count wherever the name comes up
 * @returns {Check[]}
 */
export function checkedPlaces(names, { found, choices }) {
  const chain = placeChain(
    names.map((name) => {
      const choice = choices.get(name);
      if (choice === LEFT_OUT) return [];
      return choice ? [choice] : (found.get(name) ?? []);
    }),
  );
  return names.map((name, index) => {
    const { place, mustCheck } = chain[index];
    const choice = choices.get(name);
    if (choice) return { name, place, state: choice === LEFT_OUT ? 'leftOut' : 'chosen' };
    if (!found.has(name)) return { name, state: 'waiting' };
    if (!place) return { name, state: 'missing' };
    return { name, place, state: mustCheck ? 'several' : 'found' };
  });
}
