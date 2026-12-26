import { describe, expect, it } from 'vitest';
import { checkedPlaces, LEFT_OUT } from '../src/lib/itineraryCheck.js';

const TRIER = { name: 'Trier', lat: 49.757, lon: 6.641 };
const METZ = { name: 'Metz', lat: 49.12, lon: 6.177 };
const MUNSTER = { name: 'Munster', lat: 48.041, lon: 7.137 };
const OTHER_MUNSTER = { name: 'Munster', lat: 52.988, lon: 10.09 };

const check = (names, { found = [], choices = [] }) =>
  checkedPlaces(names, { found: new Map(found), choices: new Map(choices) });

describe('checkedPlaces', () => {
  it('says of each name what is known of it', () => {
    const found = [
      ['Trier', [TRIER]],
      ['Munster', [OTHER_MUNSTER, MUNSTER]],
      ['Nowhere', []],
    ];
    expect(check(['Trier', 'Munster', 'Nowhere', 'Later', 'Trier'], { found })).toEqual([
      { name: 'Trier', state: 'found', place: TRIER },
      { name: 'Munster', state: 'several', place: MUNSTER },
      { name: 'Nowhere', state: 'missing' },
      { name: 'Later', state: 'waiting' },
      { name: 'Trier', state: 'found', place: TRIER },
    ]);
  });

  it('takes what the rider chose wherever the name comes up', () => {
    const found = [
      ['Trier', [TRIER]],
      ['Munster', [MUNSTER, OTHER_MUNSTER]],
    ];
    const choices = [['Munster', OTHER_MUNSTER]];
    const chosen = { name: 'Munster', state: 'chosen', place: OTHER_MUNSTER };
    expect(check(['Munster', 'Trier', 'Munster'], { found, choices })).toEqual([
      chosen,
      { name: 'Trier', state: 'found', place: TRIER },
      chosen,
    ]);
  });

  it('needs no answer for what the rider chose or left out', () => {
    const choices = [
      ['Metz', METZ],
      ['Trier', LEFT_OUT],
    ];
    const [metz, trier] = check(['Metz', 'Trier'], { choices });
    expect(metz).toEqual({ name: 'Metz', state: 'chosen', place: METZ });
    expect(trier.state).toBe('leftOut');
    expect(trier.place).toBeUndefined();
  });

  it('does not lead the way over a place that is left out', () => {
    const found = [
      ['North', [OTHER_MUNSTER]],
      ['Munster', [MUNSTER, OTHER_MUNSTER]],
      ['Trier', [TRIER]],
    ];
    const names = ['North', 'Munster', 'Trier'];
    const munster = (choices) => check(names, { found, choices })[1].place;
    expect(munster([['North', LEFT_OUT]])).toEqual(MUNSTER);
  });
});
