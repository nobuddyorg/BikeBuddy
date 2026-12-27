import { describe, expect, it } from 'vitest';
import { lookBackWords } from '../src/lib/lookBackWords.js';
import { LANGUAGES, languageOf, plain } from './language.setup.js';

const wordsIn = (code) => lookBackWords(languageOf(code));
const english = wordsIn('en');
const textsOf = (figures) => figures.map(({ text }) => plain(text));

const part = (changes = {}) => ({
  ...{ kind: 'ridden', number: 3, count: 1, date: '2027-06-04', name: 'Colmar – Triberg' },
  figures: { km: 212.4 },
  ...changes,
});
const TRIP = { kind: 'trip', parts: [part(), part(), part({ kind: 'rest', count: 2 })] };
const COLLECTION = { kind: 'collection', parts: [part(), part()] };
const ALL = { km: 212.4, movingSeconds: 16_200, climbMetres: 2310.4, highestMetres: 1493 };

describe('what is said of a part', () => {
  it('counts the days of a trip and the tours of a collection', () => {
    expect(english.counted(TRIP, part())).toBe('Day 3');
    expect(english.counted(COLLECTION, part())).toBe('Tour 3');
    expect(english.counted(TRIP, part({ kind: 'rest' }))).toBe('1 rest day');
    expect(english.counted(TRIP, part({ kind: 'rest', count: 2 }))).toBe('2 rest days');
  });

  it('has its name, or else which one it is', () => {
    expect(english.name(TRIP, part())).toBe('Colmar – Triberg');
    expect(english.name(TRIP, part({ name: '' }))).toBe('Day 3');
  });

  it('is told from others by its number in a trip, where days at one hotel have one name', () => {
    expect(english.listed(TRIP, part())).toBe('Day 3');
    expect(english.listed(COLLECTION, part())).toBe('Colmar – Triberg');
    expect(english.listed(COLLECTION, part({ name: '' }))).toBe('Tour 3');
  });

  it('has its date, if there is one', () => {
    expect(plain(english.date(part()))).toMatch(/^Fri,? 4 Jun$/);
    expect(english.date(part({ date: '' }))).toBe('');
  });

  it('is listed as a day, or as the ride by its name', () => {
    expect(english.listed(TRIP, part())).toBe('Day 3');
    expect(english.listed(COLLECTION, part())).toBe('Colmar – Triberg');
    expect(english.listed(COLLECTION, part({ name: '' }))).toBe('Tour 3');
  });

  it('has the figures of a ride as far as they are known, each with a name or a word', () => {
    expect(english.figures(part({ figures: ALL }))).toEqual([
      { text: expect.stringContaining('212'), name: 'Distance' },
      { text: expect.stringContaining('4'), name: 'Moving time' },
      { text: expect.stringMatching(/climb/) },
      { text: expect.stringMatching(/highest/i) },
    ]);
    expect(textsOf(english.figures(part()))).toEqual(['212 km']);
    expect(english.figures(part({ figures: {} }))).toEqual([]);
  });

  it('says of a planned one that it is planned, and of a day of rest nothing', () => {
    const planned = (figures) => textsOf(english.figures(part({ kind: 'planned', figures })));
    expect(planned({ plannedKm: 190 })).toEqual(['190 km', 'planned']);
    expect(planned({})).toEqual(['planned']);
    expect(english.figures(part({ kind: 'rest', figures: {} }))).toEqual([]);
    expect(english.figures(part({ kind: 'planned', figures: { plannedKm: 1 } }))[0].name).toBe(
      'Distance',
    );
  });
});

describe('what is said of all of it', () => {
  it('sums up what was ridden, in days or in tours', () => {
    const totals = { ...ALL, ridden: 5, planned: 1 };
    expect(textsOf(english.totals({ kind: 'trip', totals }))).toEqual([
      ...['5 days ridden', '212 km', expect.any(String), expect.stringContaining('2,310')],
      expect.stringContaining('1,493'),
    ]);
    expect(textsOf(english.totals({ kind: 'collection', totals: { ridden: 1 } }))).toEqual([
      '1 tour',
    ]);
  });

  describe('what the sums leave out', () => {
    const parts = [1, 2, 3, 4].map((number) => part({ id: String(number), number, name: '' }));
    const ids = parts.map(({ id }) => id);
    const leftOut = (kind, totals) =>
      textsOf(english.leftOut({ kind, parts, totals: { ...ALL, ...totals } }));

    it('is named beside the sums', () => {
      expect(leftOut('trip', { withoutTime: ids.slice(1, 3), withoutClimb: ['4'] })).toEqual([
        'Moving time without Day 2, Day 3 · Elevation gain without Day 4',
      ]);
      const totals = { ...ALL, ridden: 4, withoutTime: ['2'] };
      expect(english.totals({ kind: 'trip', parts, totals }).pop()).toEqual({
        text: 'Moving time without Day 2',
        isNote: true,
      });
    });

    it('is counted where it is much', () => {
      expect(leftOut('trip', { withoutTime: ids.slice(1) })).toEqual([
        'Moving time without Day 2, Day 3, Day 4',
      ]);
      expect(leftOut('trip', { withoutTime: ids })).toEqual(['Moving time without 4 days']);
      expect(leftOut('collection', { withoutClimb: ids })).toEqual([
        'Elevation gain without 4 tours',
      ]);
    });

    it('is nothing where there is no sum', () => {
      const unknown = { movingSeconds: undefined, climbMetres: undefined };
      expect(leftOut('trip', { ...unknown, withoutTime: ids, withoutClimb: ids })).toEqual([]);
      expect(leftOut('trip', {})).toEqual([]);
    });
  });

  it('names a record, the longest one by what it is among', () => {
    expect(english.recordName(TRIP, 'longest')).toBe('Longest day');
    expect(english.recordName(COLLECTION, 'longest')).toBe('Longest ride');
    expect(english.recordName(TRIP, 'highest')).toBe('Highest point');
  });

  it.each([
    ['longest', 212.4, '212 km'],
    ['highest', 1493.2, '1,493 m'],
    ['climb', 2310.4, '2,310 m'],
    ['curves', 1140.4, '1,140° of turning per km'],
    ['average', 47.25, '47.3 km/h'],
  ])('has the value of the record "%s"', (record, value, said) => {
    expect(plain(english.recordValue(record, value))).toBe(said);
  });

  it('says from where to where the heights go', () => {
    expect(plain(english.heights({ lowest: 98, highest: 1493 }))).toBe('Between 98 m and 1,493 m');
  });

  it('says where a replay is, counting the days of rest, and what it was in the end', () => {
    expect(plain(english.replayed(TRIP, part()))).toBe('Day 3 of 4 · Colmar – Triberg · 212 km');
    expect(plain(english.replayed(COLLECTION, part({ name: '', figures: {} })))).toBe(
      'Tour 3 of 2',
    );
    expect(plain(english.replayEnd({ totals: { km: 1640 } }))).toBe('That was it: 1,640 km');
    expect(plain(english.replayEnd({ totals: {} }))).toMatch(/^That was it: 0/);
  });

  it('says how long this rider needs, and from what that is known', () => {
    expect(english.pace({ share: 0.08, days: 6 })).toBe(
      'You usually need 8% longer than planned. Worked out from 6 ridden days.',
    );
    expect(english.pace({ share: 0, days: 5 })).toMatch(/^You usually need 0% less time/);
    expect(english.pace({ share: -0.05, days: 5 })).toMatch(/^You usually need 5% less time/);
  });
});

describe.each(LANGUAGES)('in %s', (code) => {
  const words = wordsIn(code);

  it('all sentences are filled in', () => {
    const said = [
      ...['longest', 'highest', 'climb', 'curves', 'average'].flatMap((record) => [
        words.recordName(TRIP, record),
        words.recordName(COLLECTION, record),
        words.recordValue(record, 12),
      ]),
      words.heights({ lowest: 1, highest: 2 }),
      words.replayed(TRIP, part()),
      words.replayed(COLLECTION, part()),
      words.replayEnd({ totals: ALL }),
      words.pace({ share: 0.08, days: 5 }),
      words.pace({ share: -0.08, days: 5 }),
      ...textsOf(
        words.totals({
          kind: 'trip',
          parts: [part({ id: 'a' })],
          totals: { ...ALL, ridden: 2, withoutTime: ['a'] },
        }),
      ),
      ...textsOf(words.figures(part({ kind: 'planned' }))),
    ];
    for (const text of said) {
      expect(text).not.toMatch(/[{}]|undefined|NaN/);
      // A key without its text would be shown as it is.
      expect(text).not.toMatch(/^[a-z]+(\.[a-zA-Z]+)+$/);
    }
  });
});
