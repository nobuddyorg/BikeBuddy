import { describe, expect, it } from 'vitest';
import { collectionRuleWords } from '../src/lib/collectionRuleWords.js';
import { LANGUAGES, languageOf, plain } from './language.setup.js';

const english = collectionRuleWords(languageOf('en'));
const REGION = { south: 46, west: 7, north: 48, east: 12 };

describe('what is said of a rule', () => {
  it('names each of its conditions, the months in their order', () => {
    const rule = {
      year: 2026,
      months: [7, 6],
      region: REGION,
      minKm: 100,
      maxKm: 1200,
      name: 'Pass',
    };
    expect(plain(english.rule(rule))).toBe(
      'Rides by a rule: 2026 · Jun, Jul · one region · from 100 km · up to 1,200 km · “Pass”',
    );
    expect(rule.months).toEqual([7, 6]);
  });

  it('names only those it has', () => {
    expect(english.rule({ months: [1, 12] })).toBe('Rides by a rule: Jan, Dec');
    expect(english.rule({ year: 2025, leftOut: ['a'] })).toBe('Rides by a rule: 2025');
  });

  it('says how many rides fit, and that not all of them have room', () => {
    expect(english.fitting({ fitting: 1, room: 500 })).toBe('1 ride fits.');
    expect(english.fitting({ fitting: 500, room: 500 })).toBe('500 rides fit.');
    expect(english.fitting({ fitting: 201, room: 200 })).toBe(
      '201 rides fit. A collection holds up to 200 tours. The newest go in; once it is full, no more are added.',
    );
  });

  it('says how many were taken out by hand, if any', () => {
    expect(english.leftOut({ leftOut: ['a'] })).toBe('1 ride taken out by hand');
    expect(english.leftOut({ leftOut: ['a', 'b'] })).toBe('2 rides taken out by hand');
    expect(english.leftOut({ year: 2026 })).toBe('');
    expect(english.leftOut()).toBe('');
  });

  it.each(LANGUAGES)('is filled in in %s', (code) => {
    const words = collectionRuleWords(languageOf(code));
    const said = [
      words.rule({ months: [3], region: REGION, minKm: 1, maxKm: 2, name: 'Pass' }),
      words.fitting({ fitting: 501, room: 500 }),
      words.leftOut({ leftOut: ['a', 'b'] }),
    ];
    for (const text of said) expect(text).not.toMatch(/[{}]|undefined|\b[a-z]+\.[a-zA-Z]+/);
  });
});
