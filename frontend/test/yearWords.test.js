import { describe, expect, it } from 'vitest';
import { yearWords } from '../src/lib/yearWords.js';
import { LANGUAGES, languageOf, plain } from './language.setup.js';

const english = yearWords(languageOf('en'));
const JUNE = { startDate: '2026-06-04', dayCount: 4, tourIds: ['a', 'b'], km: 780 };

describe('what is said of a year', () => {
  const before = (km) => ({ year: 2025, km });

  it('compares it with the year before', () => {
    expect(english.compared({ km: 1120, before: before(1000) })).toBe('12% more than in 2025');
    expect(english.compared({ km: 880, before: before(1000) })).toBe('12% less than in 2025');
  });

  it('does not make a difference of less than half a percent', () => {
    expect(english.compared({ km: 1004, before: before(1000) })).toBe('As much as in 2025');
    expect(english.compared({ km: 996, before: before(1000) })).toBe('As much as in 2025');
  });

  it('names the distance of a year in which hardly anything was ridden', () => {
    expect(english.compared({ km: 3000, before: before(1000) })).toBe('200% more than in 2025');
    expect(plain(english.compared({ km: 3001, before: before(1000) }))).toBe('2025: 1,000 km');
  });

  it('compares it with nothing if nothing was ridden before', () => {
    expect(english.compared({ km: 1120, before: before(0) })).toBe('');
  });

  it('says how far one had come by the same day', () => {
    expect(plain(english.byToday(before(3100)))).toBe('2025 up to the same day: 3,100 km');
  });
});

describe('what is said of earlier rides', () => {
  it('names the rides of this day', () => {
    expect(english.ago({ years: 1, names: ['Stelvio'] })).toBe('A year ago today: Stelvio');
    expect(english.ago({ years: 3, names: ['Furka', 'Grimsel'] })).toBe(
      '3 years ago today: Furka, Grimsel',
    );
  });

  it('asks whether these rides were a trip', () => {
    expect(plain(english.suggestion(JUNE))).toMatch(
      /^4\s?–\s?7 Jun 2026: 2 tours, 780 km\. Was that a trip\?$/,
    );
  });
});

it.each(LANGUAGES)('all of it is filled in in %s', (code) => {
  const words = yearWords(languageOf(code));
  const said = [
    ...[1120, 880, 1000, 9000].map((km) =>
      words.compared({ km, before: { year: 2025, km: 1000 } }),
    ),
    words.byToday({ year: 2025, km: 3100 }),
    words.ago({ years: 1, names: ['Furka'] }),
    words.ago({ years: 2, names: ['Furka'] }),
    words.suggestion(JUNE),
  ];
  for (const text of said) expect(text).not.toMatch(/[{}]|undefined|\b[a-z]+\.[a-zA-Z]+/);
});
