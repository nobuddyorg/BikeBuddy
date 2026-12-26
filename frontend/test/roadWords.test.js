import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { SUPPORTED_LOCALES, translate } from '../src/lib/i18n.js';
import { createRoadWords } from '../src/lib/roadWords.js';

const messagesOf = (code) =>
  JSON.parse(readFileSync(new URL(`../src/locales/${code}.json`, import.meta.url), 'utf8'));

const wordsIn = (code) => {
  const { intlLocale } = SUPPORTED_LOCALES.find((locale) => locale.code === code);
  const messages = messagesOf(code);
  return createRoadWords({
    translate: (key, params) => translate({ messages, key, params, locale: intlLocale }),
    locale: intlLocale,
  });
};
let words;
beforeEach(() => {
  words = wordsIn('en');
});
/** With the spaces of numbers and units as a reader sees them. */
const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');

const TODAY = '2090-06-03';
const THIS_MORNING = { copied: { date: TODAY, minute: 492 }, today: TODAY };
const LAST_NIGHT = { copied: { date: '2090-06-02', minute: 1310 }, today: TODAY };

describe('the copy on this device', () => {
  it('says from when it is, with the date if that was another day', () => {
    expect(words.offline(THIS_MORNING)).toBe('Offline. As of 08:12.');
    expect(words.offline(LAST_NIGHT)).toBe('Offline. As of Fri 2 Jun, 21:50.');
  });

  it('says beforehand that the trip opens without a network', () => {
    expect(words.ready(THIS_MORNING)).toBe('Also opens without a network. As of 08:12.');
    expect(words.ready(LAST_NIGHT)).toBe('Also opens without a network. As of Fri 2 Jun, 21:50.');
  });
});

describe('the hours of a hotel', () => {
  it.each([
    [{ checkInFromMinute: 900, checkInUntilMinute: 1230 }, 'Check-in from 15:00 to 20:30'],
    [{ checkInFromMinute: 0 }, 'Check-in from 00:00'],
    [{ checkInUntilMinute: 1230 }, 'Check-in until 20:30'],
    [{ checkInUntilMinute: 0 }, 'Check-in until 00:00'],
    [{}, ''],
  ])('of %o are "%s"', (stay, text) => {
    expect(words.checkIn(stay)).toBe(text);
  });
});

describe('a ride and a day', () => {
  it('fit, or may fit', () => {
    expect(words.match({ kind: 'fits', name: 'Over the crest', number: 2 })).toEqual({
      text: '“Over the crest” fits day 2.',
      action: 'Add to day 2',
    });
    expect(words.match({ kind: 'maybe', name: 'Over the crest', number: 2 }).text).toBe(
      '“Over the crest” may belong to day 2. Its date is one day off.',
    );
  });

  it('are compared in kilometres', () => {
    const day = { plannedKm: 212.4, riddenKm: 230.8 };
    expect(plain(words.plannedAndRidden(day))).toBe('Planned 212 km, ridden 231 km');
  });
});

describe('photos that wait', () => {
  it('are counted, one of them too', () => {
    expect(words.waitingPhotos({ count: 1, number: 2 })).toEqual({
      text: '1 photo is waiting for the ride of day 2.',
      action: 'Add 1 photo to the ride of day 2',
    });
    expect(words.waitingPhotos({ count: 6, number: 2 })).toEqual({
      text: '6 photos are waiting for the ride of day 2.',
      action: 'Add 6 photos to the ride of day 2',
    });
  });
});

it('somebody at home reads where the rider goes and when they are there', () => {
  expect(words.arrivalMessage({ place: 'Colmar', arriveMinute: 845 })).toBe(
    'I am on my way to Colmar and will arrive at about 14:05.',
  );
});

describe('in every language', () => {
  const codes = SUPPORTED_LOCALES.map(({ code }) => code);

  it.each(codes)('%s fills every gap of every sentence', (code) => {
    const inLanguage = wordsIn(code);
    const sentences = [
      inLanguage.offline(THIS_MORNING),
      inLanguage.offline(LAST_NIGHT),
      inLanguage.ready(THIS_MORNING),
      inLanguage.ready(LAST_NIGHT),
      inLanguage.checkIn({ checkInFromMinute: 900, checkInUntilMinute: 1230 }),
      inLanguage.checkIn({ checkInFromMinute: 900 }),
      inLanguage.checkIn({ checkInUntilMinute: 1230 }),
      ...['fits', 'maybe'].flatMap((kind) =>
        Object.values(inLanguage.match({ kind, name: 'Vosges', number: 2 })),
      ),
      inLanguage.plannedAndRidden({ plannedKm: 212, riddenKm: 231 }),
      ...[1, 6].flatMap((count) => Object.values(inLanguage.waitingPhotos({ count, number: 2 }))),
      inLanguage.arrivalMessage({ place: 'Colmar', arriveMinute: 845 }),
    ];
    for (const sentence of sentences) {
      expect(sentence).toMatch(/\s/);
      expect(sentence).not.toMatch(/[{}]|undefined/);
    }
  });

  it.each(codes)('%s has the same gaps in every sentence of the road as English', (code) => {
    const isOfRoad = (key) =>
      /^(today|position|navigate|emergency|tell|offline|rides|note|waiting|shared)\./.test(key);
    const gapsOf = (messages) =>
      Object.entries(messages)
        .filter(([key]) => isOfRoad(key))
        .map(([key, text]) => [key, (text.match(/\{\w+\}/g) ?? []).toSorted()]);
    const gaps = gapsOf(messagesOf(code));
    expect(gaps).toEqual(gapsOf(messagesOf('en')));
    expect(gaps.length).toBeGreaterThan(90);
  });
});
