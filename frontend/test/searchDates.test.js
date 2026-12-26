import { describe, expect, it } from 'vitest';
import { dayOfRide, daysOfTrip, dayTests } from '../src/lib/searchDates.js';
import { foldedWords } from '../src/lib/searchText.js';

/** Whether all words are said of a day. */
const isSaid = (words, [year, month, day], locale = 'en-GB') =>
  dayTests(foldedWords(words), locale).every((isSaidOf) => isSaidOf({ year, month, day }));

const JUNE_14 = [2026, 6, 14];

describe('dayTests', () => {
  it.each([
    ['en-GB', 'June', 'March', 'Sept', 'dec'],
    ['de-DE', 'Juni', 'März', 'Sept.', 'Dez'],
    ['es-ES', 'junio', 'marzo', 'sep', 'diciembre'],
    ['fr-FR', 'juin', 'mars', 'sept.', 'déc.'],
    ['it-IT', 'giugno', 'marzo', 'set', 'dicembre'],
    ['nl-NL', 'juni', 'mrt', 'september', 'dec'],
    ['pt-PT', 'junho', 'março', 'set', 'dezembro'],
  ])(
    'knows the months in the language of the rider, %s',
    (locale, june, march, september, december) => {
      expect(isSaid(june, JUNE_14, locale)).toBe(true);
      expect(isSaid(june, [2026, 7, 14], locale)).toBe(false);
      expect(isSaid(march, [2026, 3, 1], locale)).toBe(true);
      expect(isSaid(september, [2026, 9, 1], locale)).toBe(true);
      expect(isSaid(december, [2026, 12, 31], locale)).toBe(true);
    },
  );

  it('knows a month by its first three letters, not by two', () => {
    expect(isSaid('jun', JUNE_14)).toBe(true);
    expect(isSaid('ju', JUNE_14)).toBe(false);
    expect(isSaid('jui', [2026, 7, 1], 'fr-FR')).toBe(true);
    expect(isSaid('jui', JUNE_14, 'fr-FR')).toBe(true);
    expect(isSaid('maerz', [2026, 3, 1], 'de-DE')).toBe(true);
    expect(isSaid('marz', [2026, 3, 1], 'de-DE')).toBe(true);
  });

  it('knows a year by all of its digits', () => {
    expect(isSaid('2026', JUNE_14)).toBe(true);
    expect(isSaid('2025', JUNE_14)).toBe(false);
    expect(isSaid('202', JUNE_14)).toBe(false);
    expect(isSaid('20261', JUNE_14)).toBe(false);
    expect(isSaid('x2026', JUNE_14)).toBe(false);
    expect(isSaid('June 2026', JUNE_14)).toBe(true);
    expect(isSaid('June 2025', JUNE_14)).toBe(false);
  });

  it('takes a number beside the name of a month for the day', () => {
    expect(isSaid('14 June', JUNE_14)).toBe(true);
    expect(isSaid('June 14, 2026', JUNE_14)).toBe(true);
    expect(isSaid('6 June', JUNE_14)).toBe(false);
    expect(isSaid('6 June', [2026, 6, 6])).toBe(true);
  });

  it('reads a date in numbers as it is written where the rider lives, or as ISO has it', () => {
    expect(isSaid('14.06.2026', JUNE_14, 'de-DE')).toBe(true);
    expect(isSaid('14/6', JUNE_14)).toBe(true);
    expect(isSaid('6/14', JUNE_14)).toBe(false);
    expect(isSaid('6/14', JUNE_14, 'en-US')).toBe(true);
    expect(isSaid('2026-06-14', JUNE_14)).toBe(true);
    expect(isSaid('2026-14-06', JUNE_14)).toBe(false);
    expect(isSaid('06/2026', JUNE_14)).toBe(true);
    expect(isSaid('2026-06', JUNE_14)).toBe(true);
    expect(isSaid('14/2026', JUNE_14)).toBe(false);
  });

  it('takes a number for a month only beside a whole year', () => {
    const [isSaidOfSix] = dayTests(foldedWords('6 2026'), 'en-GB');
    expect(isSaidOfSix({ year: 2026, month: 6, day: 14 })).toBe(true);
    for (const words of ['6 20261', '6 x2026', '6 Alps']) {
      const [isSaidOf] = dayTests(foldedWords(words), 'en-GB');
      expect(isSaidOf({ year: 2026, month: 6, day: 14 })).toBe(false);
    }
  });

  it('says nothing of a day for any other number or word', () => {
    expect(isSaid('6', JUNE_14)).toBe(false);
    expect(isSaid('14', JUNE_14)).toBe(false);
    expect(isSaid('14 6 26', JUNE_14)).toBe(false);
    expect(isSaid('6 2025 2026', JUNE_14)).toBe(false);
    expect(isSaid('Alps', JUNE_14)).toBe(false);
    expect(isSaid('200', JUNE_14)).toBe(false);
  });
});

describe('the days of a ride and of a trip', () => {
  it('are the one the lists show, where the rider is', () => {
    expect(dayOfRide('2026-06-14T10:00:00Z')).toEqual([{ year: 2026, month: 6, day: 14 }]);
    expect(dayOfRide(undefined)).toEqual([]);
  });

  it('are all from the first to the last, over the end of a month', () => {
    expect(daysOfTrip({ startDate: '2026-05-31', dayCount: 2 })).toEqual([
      { year: 2026, month: 5, day: 31 },
      { year: 2026, month: 6, day: 1 },
    ]);
    expect(daysOfTrip({ dayCount: 3 })).toEqual([]);
    expect(daysOfTrip({ startDate: '2026-05-31' })).toEqual([]);
  });
});
