import { beforeEach, describe, expect, it } from 'vitest';
import { formatDuration } from '../src/lib/format.js';
import { createHelperWords } from '../src/lib/helperWords.js';
import { NEARBY_KINDS } from '../src/lib/nearbyPlaces.js';
import { languageOf, LANGUAGES, plain } from './language.setup.js';

const wordsOf = (code) => {
  const { t, locale } = languageOf(code);
  return createHelperWords({ translate: t, locale });
};
/** As this Node writes it: "min" or "mins". */
const lasting = (seconds, locale = 'en-GB') => plain(formatDuration(seconds, locale));

describe('the sentences of what helps to plan', () => {
  let words;
  beforeEach(() => {
    words = wordsOf('en');
  });

  it('say how long a first draft is and where its days end', () => {
    const draft = { distanceKm: 771, seconds: 64_800 };
    expect(plain(words.draftSummary({ days: 4, ...draft }))).toBe(
      `4 days, 771 km, ${lasting(64_800)} of riding`,
    );
    expect(plain(words.draftSummary({ days: 1, ...draft }))).toMatch(/^1 day, /);
    expect(words.draftDay({ number: 2, place: 'La Bresse', isLast: false })).toBe(
      'Day 2: to near La Bresse',
    );
    expect(words.draftDay({ number: 4, place: 'Colmar', isLast: true })).toBe('Day 4: to Colmar');
    expect(plain(words.draftTooFar(1620))).toMatch(/^That is 1,620 km as the crow flies/);
  });

  it('call a place without a name what it is, and say how far it is', () => {
    expect(words.nearbyName({ kind: 'fuel', name: 'Avia' })).toBe('Avia');
    expect(words.nearbyName({ kind: 'fuel', name: '' })).toBe('Petrol station');
    expect(plain(words.nearbyAway({ distanceKm: 2.4 }))).toBe('2.4 km away, as the crow flies');
    expect(plain(words.nearbyAway({ distanceKm: 2.4, fromRouteKm: 0.3 }))).toBe(
      '2.4 km away, as the crow flies · 0.3 km from the route',
    );
    expect(plain(words.nearbyAway({ distanceKm: 2.4, fromRouteKm: 0.05 }))).toMatch(
      /0.1 km from the route$/,
    );
    expect(plain(words.nearbyAway({ distanceKm: 2.4, fromRouteKm: 0.04 }))).toMatch(
      /· on the route$/,
    );
  });

  it('say where the range of the tank ends, and what was taken off it', () => {
    expect(plain(words.fuelEnds(212))).toBe('Range ends after 212 km, with 15% in reserve');
  });

  it('say what each pays, and what does not divide', () => {
    const split = (rest) => ({
      share: { amount: 33.33, currency: 'EUR' },
      rest: { amount: rest, currency: 'EUR' },
    });
    expect(words.money({ amount: 1250.5, currency: 'CHF' })).toBe('1,250.50 CHF');
    expect(words.money({ amount: 96, currency: 'EUR' })).toBe('96 EUR');
    expect(words.perPerson(split(0))).toBe('33.33 EUR per person');
    expect(words.perPerson(split(0.01))).toBe('33.33 EUR per person, 0.01 EUR left over');
  });

  it.each([
    [0, 'north'],
    [44, 'north-east'],
    [90, 'east'],
    [135, 'south-east'],
    [180, 'south'],
    [225, 'south-west'],
    [270, 'west'],
    [315, 'north-west'],
    [350, 'north'],
  ])('name the direction of a loop at %i degrees', (bearing, direction) => {
    expect(words.loopDirection(bearing)).toBe(`To the ${direction}`);
  });

  it('say of a loop how long it is, and only what is worth a word', () => {
    expect(plain(words.loopFigures({ distanceKm: 64, seconds: 10_140 }))).toBe(
      `64 km, ${lasting(10_140)}`,
    );
    expect(words.loopNotes({ twiceShare: 0.24, riddenShare: 0.1 })).toBe('');
    expect(words.loopNotes({ twiceShare: 0.42, riddenShare: 0.25 })).toBe(
      'about 40% there and back on the same road · about 30% you have ridden before',
    );
  });

  it('say what a holiday may mean, and nothing where nobody knows', () => {
    const holiday = (kind) => words.holiday({ kind, country: 'FR', town: 'Colmar' });
    expect(holiday('country')).toBe('Public holiday (France): many shops may be closed.');
    expect(holiday('region')).toBe(
      'Public holiday in the region around Colmar: many shops may be closed.',
    );
    expect(holiday('partly')).toBe(
      'Public holiday in parts of the region around Colmar: many shops may be closed.',
    );
    expect(holiday('none')).toBe('');
    expect(holiday('unknown')).toBe('');
  });

  it.each(LANGUAGES)('are whole in %s', (code) => {
    const spoken = wordsOf(code);
    const said = [
      spoken.draftSummary({ days: 4, distanceKm: 771, seconds: 64_800 }),
      spoken.draftDay({ number: 2, place: 'Odern', isLast: false }),
      spoken.draftDay({ number: 2, place: 'Odern', isLast: true }),
      spoken.draftTooFar(1620),
      ...NEARBY_KINDS.map((kind) => spoken.nearbyName({ kind, name: '' })),
      spoken.nearbyAway({ distanceKm: 2.4, fromRouteKm: 0.3 }),
      spoken.nearbyAway({ distanceKm: 2.4, fromRouteKm: 0 }),
      spoken.fuelEnds(212),
      ...[0, 0.01].map((rest) =>
        spoken.perPerson({
          share: { amount: 5, currency: 'EUR' },
          rest: { amount: rest, currency: 'EUR' },
        }),
      ),
      ...[0, 45, 90, 135, 180, 225, 270, 315].map(spoken.loopDirection),
      spoken.loopNotes({ twiceShare: 0.4, riddenShare: 0.4 }),
      ...['country', 'region', 'partly'].map((kind) =>
        spoken.holiday({ kind, country: 'CH', town: 'Mels' }),
      ),
    ];
    const isUnfinished = (text) => text === '' || /[{}]|\w+\.[a-z]\w+/.test(text);
    expect(said.filter(isUnfinished)).toEqual([]);
    expect(new Set(said).size).toBe(said.length);
  });
});
