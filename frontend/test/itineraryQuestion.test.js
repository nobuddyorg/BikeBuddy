import { readFileSync } from 'node:fs';

import { describe, it, expect } from 'vitest';

import { itineraryQuestion } from '../src/lib/itineraryQuestion.js';
import { readItinerary } from '../src/lib/itineraryText.js';

const LOCALES = ['de', 'en', 'es', 'fr', 'it', 'nl', 'pt'];
const EXAMPLE_KEYS = ['Name', 'Start', 'Next', 'Rest'].map(
  (part) => `itinerary.question.example${part}`,
);

const stringsOf = (locale) =>
  JSON.parse(readFileSync(new URL(`../src/locales/${locale}.json`, import.meta.url), 'utf8'));
const translatorOf = (locale) => {
  const strings = stringsOf(locale);
  return (key, values = {}) => {
    expect(strings).toHaveProperty([key]);
    return strings[key].replace(/\{(\w+)\}/g, (_, name) => {
      expect(values).toHaveProperty(name);
      return String(values[name]);
    });
  };
};
const WISH = {
  start: 'Trier, DE',
  destination: '',
  days: 6,
  kmPerDay: 250,
  motorwayKm: 0,
  wishes: '',
};

describe('itineraryQuestion', () => {
  it('asks for a round trip on country roads', () => {
    expect(itineraryQuestion(WISH, translatorOf('en'))).toBe(`Plan a motorbike trip for me.
Start and finish: Trier, DE.
Days: 6. About 250 km a day.
Winding country roads, no motorways.

Answer only in exactly this form, one line per day, nothing else:
Trip: name of the trip
Day 1: start, country code > stop, country code > overnight town, country code
Day 2: overnight town of day 1, country code > stop, country code > overnight town, country code
Day 3: Rest in town, country code

Rules: at most 5 places a day. Each day starts where the day before ended. A rest day only if I ask for one. Country codes have two capital letters, such as DE. Only real towns, passes and sights, written as on a map. No coordinates, no explanations.`);
  });

  it('names another destination, the motorway and the wishes', () => {
    const wish = {
      ...WISH,
      destination: 'Nice, FR',
      motorwayKm: 60,
      wishes: ' Castles,\n\nno gravel\n',
    };
    const lines = itineraryQuestion(wish, translatorOf('en')).split('\n');
    expect(lines[1]).toBe('Start: Trier, DE. Finish: Nice, FR.');
    expect(lines[3]).toBe(
      'Winding country roads. Motorway only to leave the start and to reach the finish, at most 60 km each time.',
    );
    expect(lines[4]).toBe('My wishes: Castles, no gravel');
  });

  it.each(LOCALES)('is answered in a layout that is read, in %s', (locale) => {
    const translate = translatorOf(locale);
    const question = itineraryQuestion({ ...WISH, motorwayKm: 60, wishes: 'x' }, translate);
    const layout = EXAMPLE_KEYS.map((key) => translate(key));
    expect(question).toContain(layout.join('\n'));
    const { name, days, unread } = readItinerary(layout.join('\n'));
    expect(name).not.toBe('');
    expect(days.map(({ places }) => places.length)).toEqual([3, 3, 1]);
    expect(days.map(({ isRest }) => isRest)).toEqual([false, false, true]);
    expect(unread).toEqual([]);
  });
});
