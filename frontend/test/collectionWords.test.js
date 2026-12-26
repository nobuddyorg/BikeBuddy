import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { collectionWords } from '../src/lib/collectionWords.js';
import { SUPPORTED_LOCALES, translate } from '../src/lib/i18n.js';

const wordsIn = (code) => {
  const { intlLocale: locale } = SUPPORTED_LOCALES.find((supported) => supported.code === code);
  const messages = JSON.parse(
    readFileSync(new URL(`../src/locales/${code}.json`, import.meta.url), 'utf8'),
  );
  return collectionWords({
    t: (key, params) => translate({ messages, key, params, locale }),
    locale,
  });
};
/** With the spaces of numbers and units as a reader sees them. */
const plain = (text) => text.replace(/[\u00a0\u202f\u2009]/g, ' ');
const english = wordsIn('en');
const partly = { state: 'partly', ridden: 2, total: 5 };

describe('what a card says', () => {
  it('counts tours, and the days of a trip, with the length as far as it is known', () => {
    expect(plain(english.size({ kind: 'collection', count: 5, km: 800 }))).toBe('5 tours · 800 km');
    expect(plain(english.size({ kind: 'trip', count: 1, km: 1640.2 }))).toBe('1 day · 1,640 km');
    expect(english.size({ kind: 'collection', count: 0, km: 0 })).toBe('0 tours');
    expect(english.size({ kind: 'trip', count: 8 })).toBe('8 days');
  });

  it('has the dates of a trip that has some', () => {
    const dates = english.dates({ startDate: '2026-09-04', dayCount: 9 });
    expect(plain(dates).replace(/\s*–\s*/, ' – ')).toMatch(/^4 – 12 Sept? 2026$/);
    expect(plain(english.dates({ startDate: '2026-09-04' }))).toMatch(/^4 Sept? 2026$/);
    expect(english.dates({ dayCount: 3 })).toBe('');
  });

  it('has the state in words, and none for an empty one', () => {
    expect(english.state(partly)).toBe('2 of 5 ridden');
    expect(english.state({ state: 'planned', ridden: 0, total: 5 })).toBe('Planned');
    expect(english.state({ state: 'ridden', ridden: 5, total: 5 })).toBe('Ridden');
    expect(english.state({ state: 'empty', ridden: 0, total: 0 })).toBe('');
  });

  it('says how much of the way was ridden, the unit once', () => {
    expect(plain(english.ridden({ riddenKm: 1335.4, km: 2800 }))).toBe('1,335 of 2,800 km ridden');
  });

  it.each([
    ['de', '2 von 5 gefahren', '335 von 800 km gefahren'],
    ['es', 'Hecho: 2 de 5', 'Hecho: 335 de 800 km'],
    ['fr', 'Fait : 2 sur 5', 'Fait : 335 sur 800 km'],
    ['it', 'Fatto: 2 su 5', 'Fatto: 335 su 800 km'],
    ['nl', '2 van 5 gereden', '335 van 800 km gereden'],
    ['pt', 'Feito: 2 de 5', 'Feito: 335 de 800 km'],
  ])('fits rides, days and kilometres alike in %s', (code, state, ridden) => {
    const words = wordsIn(code);
    expect(words.state(partly)).toBe(state);
    expect(plain(words.ridden({ riddenKm: 335, km: 800 }))).toBe(ridden);
  });
});
