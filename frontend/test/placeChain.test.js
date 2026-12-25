import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { distanceKm } from '../src/lib/earthDistance.js';
import { readItinerary } from '../src/lib/itineraryText.js';
import { placeChain } from '../src/lib/placeChain.js';
import { ENGLISH_ANSWER, GERMAN_ANSWER } from './itineraryAnswers.js';

const at = (lat, lon, name = `${lat}/${lon}`) => ({ name, lat, lon });

const namesOf = ({ text }) => readItinerary(text).days.flatMap(({ places }) => places);
const chainOf = (answer) => {
  const names = namesOf(answer);
  const chosen = placeChain(names.map((name) => answer.places[name]));
  return new Map(names.map((name, index) => [name, chosen[index]]));
};

describe('placeChain', () => {
  it('finds the Munster that lies on the way, although the search lists another one first', () => {
    const { place, mustCheck } = chainOf(ENGLISH_ANSWER).get('Munster, FR');
    expect(place).toEqual({ name: 'Munster', lat: 48.0408618, lon: 7.1371568 });
    expect(mustCheck).toBe(true);
  });

  it('asks to check only the names that several far places share', () => {
    const toCheck = (answer) =>
      [...chainOf(answer)].filter(([, { mustCheck }]) => mustCheck).map(([name]) => name);
    expect(toCheck(ENGLISH_ANSWER)).toEqual(['Munster, FR', 'Mummelsee, DE']);
    expect(toCheck(GERMAN_ANSWER)).toEqual(['Feldberg, DE']);
    expect(chainOf(ENGLISH_ANSWER).get('Mummelsee, DE').place.name).toBe('Mummelsee, Seebach');
    expect(chainOf(GERMAN_ANSWER).get('Feldberg, DE').place.name).toBe('Feldberg (Schwarzwald)');
  });

  it('takes the best match where the others lie beside it', () => {
    const [, titisee] = placeChain([
      [at(47.95, 8.2)],
      [at(47.893, 8.146, 'the lake'), at(47.917, 8.173, 'the town')],
    ]);
    expect(titisee).toEqual({ place: at(47.893, 8.146, 'the lake'), mustCheck: false });
  });

  it('draws the line at 30 km', () => {
    const nameWith = (km) => placeChain([[at(48, 8), at(48 + km / 111.195, 8)]])[0].mustCheck;
    expect(nameWith(29.9)).toBe(false);
    expect(nameWith(30.1)).toBe(true);
    const exactly30 = [at(0, 0), at(0.26979648177561916, 0)];
    expect(distanceKm(...exactly30)).toBe(30);
    expect(placeChain([exactly30])[0].mustCheck).toBe(false);
  });

  it('leaves a gap for a name nobody found, and goes on from the place before it', () => {
    const near = at(48, 8);
    const far = at(53, 13);
    expect(placeChain([[near], [], [far, at(48.1, 8)]])).toEqual([
      { place: near, mustCheck: false },
      { mustCheck: true },
      { place: at(48.1, 8), mustCheck: true },
    ]);
    expect(placeChain([[], []])).toEqual([{ mustCheck: true }, { mustCheck: true }]);
    expect(placeChain([])).toEqual([]);
  });

  it('keeps to the order of the search between equally good ways', () => {
    const [{ place }] = placeChain([[at(49, 8, 'first'), at(47, 8, 'second')], [at(48, 8)]]);
    expect(place.name).toBe('first');
    expect(placeChain([[at(1, 1), at(9, 9)]])[0].place).toEqual(at(1, 1));
  });

  it('makes the shortest way there is', () => {
    // Multiples of 5 degrees: none so near to another that it would count as the same place.
    const place = fc.record({
      lat: fc.integer({ min: -4, max: 4 }).map((step) => step * 5),
      lon: fc.integer({ min: -4, max: 4 }).map((step) => step * 5),
    });
    const candidates = fc.array(fc.array(place, { minLength: 1, maxLength: 3 }), {
      minLength: 1,
      maxLength: 5,
    });
    const lengthOf = (places) =>
      places.slice(1).reduce((sum, to, index) => sum + distanceKm(places[index], to), 0);
    const everyWay = (names) =>
      names.reduce((ways, places) => ways.flatMap((way) => places.map((to) => [...way, to])), [[]]);
    fc.assert(
      fc.property(candidates, (names) => {
        const chosen = placeChain(names).map(({ place: held }) => held);
        chosen.forEach((held, index) => expect(names[index]).toContainEqual(held));
        const shortest = Math.min(...everyWay(names).map(lengthOf));
        expect(lengthOf(chosen)).toBeCloseTo(shortest, 6);
      }),
    );
  });
});
