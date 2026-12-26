import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { SUPPORTED_LOCALES, translate } from '../src/lib/i18n.js';
import { createWeatherWords } from '../src/lib/weatherWords.js';

const srcFile = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

const wordsIn = (code) => {
  const { intlLocale } = SUPPORTED_LOCALES.find((locale) => locale.code === code);
  const messages = JSON.parse(srcFile(`locales/${code}.json`));
  return createWeatherWords({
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
const LUNCH = { fromMinute: 670, toMinute: 720 };
const EVENING = { fromMinute: 1110, toMinute: 1470 };

describe('the sky', () => {
  it.each([
    [0, 'Clear', 'sky-clear'],
    [1, 'Mostly clear', 'sky-clear'],
    [2, 'Partly cloudy', 'sky-partly'],
    [3, 'Overcast', 'sky-overcast'],
    [45, 'Fog', 'sky-fog'],
    [48, 'Fog', 'sky-fog'],
    [51, 'Drizzle', 'sky-rain'],
    [55, 'Drizzle', 'sky-rain'],
    [56, 'Freezing rain', 'sky-snow'],
    [57, 'Freezing rain', 'sky-snow'],
    [61, 'Rain', 'sky-rain'],
    [63, 'Rain', 'sky-rain'],
    [65, 'Heavy rain', 'sky-rain'],
    [66, 'Freezing rain', 'sky-snow'],
    [67, 'Freezing rain', 'sky-snow'],
    [71, 'Snow', 'sky-snow'],
    [77, 'Snow', 'sky-snow'],
    [80, 'Showers', 'sky-rain'],
    [82, 'Showers', 'sky-rain'],
    [85, 'Snow showers', 'sky-snow'],
    [86, 'Snow showers', 'sky-snow'],
    [95, 'Thunderstorm', 'sky-thunder'],
    [96, 'Thunderstorm with hail', 'sky-thunder'],
    [99, 'Thunderstorm with hail', 'sky-thunder'],
  ])('of code %i is "%s"', (code, text, icon) => {
    expect(words.sky({ code, isDay: true })).toEqual({ text, icon });
    expect(srcFile('icons.svg')).toContain(`<symbol id="${icon}"`);
  });

  it('has a moon at night, but only where it is clear', () => {
    expect(words.sky({ code: 0, isDay: false }).icon).toBe('sky-clear-night');
    expect(words.sky({ code: 3, isDay: false }).icon).toBe('sky-overcast');
    expect(srcFile('icons.svg')).toContain('<symbol id="sky-clear-night"');
  });
});

describe('a number', () => {
  it('is whole, and never minus nothing', () => {
    expect([14.4, 14.6, -0.4, -3].map(words.temperature)).toEqual(['14°C', '15°C', '0°C', '-3°C']);
    expect(plain(wordsIn('de').temperature(14))).toBe('14 °C');
  });
});

describe('a warning', () => {
  it.each([
    [{ kind: 'storm', gusts: 74.6 }, 'Storm gusts of up to 75 km/h'],
    [{ kind: 'gusty', gusts: 55 }, 'Gusty, up to 55 km/h'],
    [{ kind: 'thunderstorm', minute: 960 }, 'Thunderstorms possible around 16:00'],
    [{ kind: 'ice', minute: 0 }, 'Snow or ice possible around 00:00'],
    [{ kind: 'fog', minute: 545 }, 'Fog possible around 09:05'],
    [{ kind: 'slippery', temperature: 0 }, 'About 0°C at the highest point: may be slippery'],
    [{ kind: 'frost', minute: 480 }, 'Frost possible around 08:00: may be slippery'],
    [{ kind: 'heat', temperature: 36 }, 'Feels like 36°C'],
  ])('%o', (warning, text) => {
    expect(plain(words.warning(warning))).toBe(text);
  });
});

describe('rain on the way', () => {
  it('names its times, also those after midnight', () => {
    expect(words.rainOnWay([LUNCH])).toBe('Rain on your way 11:10 to 12:00');
    expect(words.rainOnWay([LUNCH, EVENING])).toBe(
      'Rain on your way 11:10 to 12:00 and 18:30 to 00:30',
    );
  });

  it.each([
    ['de', 'Regen unterwegs von 11:10 bis 12:00 und von 18:30 bis 00:30'],
    ['es', 'Lluvia en tu camino de 11:10 a 12:00 y de 18:30 a 00:30'],
    ['fr', 'Pluie sur ta route de 11:10 à 12:00 et de 18:30 à 00:30'],
    ['it', 'Pioggia lungo la strada dalle 11:10 alle 12:00 e dalle 18:30 alle 00:30'],
    ['nl', 'Regen onderweg van 11:10 tot 12:00 en van 18:30 tot 00:30'],
    ['pt', 'Chuva no caminho das 11:10 às 12:00 e das 18:30 às 00:30'],
  ])('is a sentence in %s', (code, text) => {
    expect(wordsIn(code).rainOnWay([LUNCH, EVENING])).toBe(text);
  });

  it('is avoided or shortened by another departure, never promised', () => {
    expect(words.departure({ departMinute: 780, wetMinutes: 0 })).toBe('Leave at 13:00: looks dry');
    expect(words.departure({ departMinute: 780, wetMinutes: 15 })).toBe(
      'Leave at 13:00: less rain',
    );
  });
});

describe('a closed road', () => {
  it('has a detour or none', () => {
    expect(plain(words.closure({ detourKm: 50.8 }))).toBe(
      'According to OpenStreetMap, a road on this day is closed at this time. Detour: 51 km.',
    );
    expect(words.closure({})).toBe(
      'According to OpenStreetMap, a road on this day is closed at this time. No way round it was found.',
    );
  });
});

describe('the rain map', () => {
  it('says what its picture shows where the rider is', () => {
    expect(words.rainHere({ rain: true, place: 'Gérardmer' })).toBe(
      'You ride in the rain near Gérardmer.',
    );
    expect(words.rainHere({ rain: true })).toBe('You ride in the rain.');
    expect(words.rainHere({ rain: false, place: 'Gérardmer' })).toBe('It looks dry where you are.');
    expect(words.rainHere({ rain: 'unknown', place: 'Gérardmer' })).toBe(
      'There is no rain data where you are.',
    );
  });
});

describe('the values of a sentence', () => {
  it('are only those that are known, a zero among them', () => {
    expect(words.values({})).toStrictEqual({});
    expect(words.values({ minute: 0, gusts: 0, temperature: 0, count: 0 })).toEqual({
      ...{ time: '00:00', speed: '0 km/h', temperature: '0°C', count: 0 },
    });
    expect(plain(words.values({ distanceKm: 0 }).distance)).toBe('0.0 km');
    // No line ends between the number and its unit.
    expect(words.values({ distanceKm: 51 }).distance).toBe('51\u00a0km');
    expect(words.values({ date: '2027-06-05', spells: [LUNCH] })).toEqual({
      ...{ date: 'Sat 5 Jun', times: '11:10 to 12:00' },
    });
  });

  /** Every sentence of the release, with the placeholders it has in English. */
  it('fill every sentence in every language', () => {
    const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map(([, name]) => name).sort();
    const english = JSON.parse(srcFile('locales/en.json'));
    const keys = Object.keys(english).filter((key) => /^(weather|rain|closure)\./.test(key));

    expect(keys.length).toBeGreaterThan(50);
    for (const { code } of SUPPORTED_LOCALES) {
      const messages = JSON.parse(srcFile(`locales/${code}.json`));
      for (const key of keys)
        expect(placeholders(messages[key]), `${key} in ${code}`).toEqual(
          placeholders(english[key]),
        );
    }
  });
});
