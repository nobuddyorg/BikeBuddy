import { describe, it, expect } from 'vitest';

import { jsonAsLines } from '../src/lib/itineraryJson.js';
import { readItinerary } from '../src/lib/itineraryText.js';

const asLines = (answer) => jsonAsLines(JSON.stringify(answer)).trim().split('\n');

describe('jsonAsLines', () => {
  it('writes the days in the layout we ask for', () => {
    const answer = {
      trip: 'To the hills',
      days: [
        { day: 1, places: ['Trier, DE', 'Metz, FR'], km: 120 },
        { day: 2, rest: 'Metz, FR' },
        { day: 3, rest: true, town: 'Metz, FR' },
      ],
    };
    expect(asLines(answer)).toEqual([
      'Trip: To the hills',
      'Day 1: Trier, DE > Metz, FR (120 km)',
      'Day 2: Rest in Metz, FR',
      'Day 3: Rest in Metz, FR',
    ]);
  });

  it.each([
    [
      'a list of lists',
      [
        ['Trier', 'Metz'],
        ['Metz', 'Nancy'],
      ],
    ],
    ['a list of lines', ['Trier > Metz', 'Metz > Nancy']],
    ['lines with their day', ['Day 1: Trier > Metz', 'Day 2: Metz > Nancy']],
    [
      'fields for each end',
      [
        { from: 'Trier', to: 'Metz' },
        { from: 'Metz', to: 'Nancy' },
      ],
    ],
    [
      'a trip around it',
      {
        trip: {
          itinerary: [
            ['Trier', 'Metz'],
            ['Metz', 'Nancy'],
          ],
        },
      },
    ],
  ])('reads %s', (_, answer) => {
    expect(asLines(answer)).toEqual(['Day 1: Trier > Metz', 'Day 2: Metz > Nancy']);
  });

  it('writes a place with its country, and the rest of it below', () => {
    const place = { name: 'Metz', country: 'FR', lat: 49, region: 'Moselle' };
    const lines = ['Day 1: Trier, DE > Metz, FR', 'lat: 49', 'region: Moselle'];
    expect(asLines([['Trier, DE', place]])).toEqual(lines);
    expect(asLines([{ stops: ['Trier, DE', place] }])).toEqual(lines);
    expect(asLines([[{ zip: 57000, name: 'Metz' }]])).toEqual(['Day 1: Metz', 'zip: 57000']);
  });

  it.each(['trip', 'name', 'title', 'Trip'])('takes "%s" for the name', (key) => {
    expect(asLines({ [key]: 'To the\n\nhills', days: [['Trier']] })[0]).toBe('Trip: To the hills');
  });

  it.each(['km', 'distance', 'distanceKm', 'KM'])('takes "%s" for the distance', (key) => {
    expect(asLines([{ route: ['Trier', 'Metz'], [key]: 90 }])).toEqual([
      'Day 1: Trier > Metz (90 km)',
    ]);
  });

  it.each(['rest', 'isRest', 'rest_day', 'Rest day', 'restDay', 'is_rest'])(
    'takes "%s" for a rest',
    (key) => {
      expect(asLines([{ [key]: true, places: ['Metz'] }])).toEqual(['Day 1: Rest in Metz']);
      expect(asLines([{ [key]: false, places: ['Trier', 'Metz'] }])).toEqual([
        'Day 1: Trier > Metz',
      ]);
    },
  );

  it.each([
    'date',
    'title',
    'theme',
    'note',
    'notes',
    'description',
    'comment',
    'comments',
    'highlight',
    'highlights',
  ])('keeps "%s" of a day beside its places', (key) => {
    expect(asLines([{ [key]: 'Curves', from: 'Trier', to: 'Metz' }])).toEqual([
      'Day 1: Trier > Metz',
      `${key}: Curves`,
    ]);
  });

  it.each([
    ['from', 'to'],
    ['start', 'end'],
    ['origin', 'destination'],
    ['Start location', 'endLocation'],
    ['departure', 'arrival'],
    ['from', 'overnight'],
    ['from', 'night'],
    ['from', 'sleep'],
    ['from', 'stay'],
  ])('leads from "%s" over the stops to "%s", in whatever order they are written', (from, to) => {
    const line = ['Day 1: Trier > Trittenheim > Metz'];
    const ends = { [to]: 'Metz', [from]: 'Trier' };
    expect(asLines([{ ...ends, stops: ['Trittenheim'] }])).toEqual(line);
    expect(asLines([{ stops: ['Trier', 'Trittenheim', 'Metz'], ...ends }])).toEqual(line);
    expect(asLines([{ via: 'Trittenheim', ...ends }])).toEqual(line);
    expect(asLines([{ stops: [], ...ends }])).toEqual(['Day 1: Trier > Metz']);
    expect(asLines([{ stops: ['Metz', 'Trier'], ...ends }])).toEqual([
      'Day 1: Trier > Metz > Trier > Metz',
    ]);
  });

  it('knows such a place with its country, and keeps other texts beside a list', () => {
    const start = { name: 'Trier', country: 'DE' };
    const end = { name: 'Metz', country: 'FR', zip: 57000 };
    const others = { weather: 'sun', town: 'Toul', hotel: { name: 'Inn' } };
    expect(asLines([{ end, start, stops: ['Trittenheim'], ...others }])).toEqual([
      'Day 1: Trier, DE > Trittenheim > Metz, FR',
      'zip: 57000',
      'weather: sun',
      'town: Toul',
      'hotel: {"name":"Inn"}',
    ]);
    expect(asLines([{ start: ['Trier', 'Metz'] }])).toEqual(['Day 1: Trier > Metz']);
    expect(asLines([{ start, end: 'Metz', hotel: { name: 'Inn' } }])).toEqual([
      'Day 1: Trier, DE > Metz',
      'hotel: {"name":"Inn"}',
    ]);
    expect(asLines([{ stops: ['Trier', 'Metz', 'Toul'], to: 'Metz' }])).toEqual([
      'Day 1: Trier > Metz > Toul > Metz',
    ]);
    expect(asLines([{ stops: ['Trier', 'Metz'], end: 5, start: null }])).toEqual([
      'Day 1: Trier > Metz',
      ...['end: 5', 'start: null'],
    ]);
    expect(asLines([{ stops: ['Trier', 'Metz'], restart: 'Toul', weekend: 'Toul' }])).toEqual([
      'Day 1: Trier > Metz',
      ...['restart: Toul', 'weekend: Toul'],
    ]);
  });

  it.each(['time', 'departure_time', 'duration', 'Hours', 'weather', 'type', 'kind'])(
    'takes no "%s" for a place',
    (key) => {
      expect(asLines([{ from: 'Trier', to: 'Metz', [key]: 'nine' }])).toEqual([
        'Day 1: Trier > Metz',
        `${key}: nine`,
      ]);
    },
  );

  it.each(['type', 'kind'])('knows a rest by its "%s"', (key) => {
    expect(asLines([{ [key]: 'Rest day', town: 'Metz' }])).toEqual([
      'Day 1: Rest in Metz',
      `${key}: Rest day`,
    ]);
    for (const other of ['theme', 'weather']) {
      expect(asLines([{ [other]: 'rest', town: 'Metz' }])[0]).toBe('Day 1: Metz');
    }
    for (const longer of [`sub${key}`, `${key}s`]) {
      expect(asLines([{ from: 'Metz', [longer]: 'rest' }])[0]).toBe('Day 1: Metz > rest');
    }
  });

  it.each([
    ['188 km', '188'],
    ['188km', '188'],
    ['~ 188 KM', '188'],
    ['1,050 km', '1,050'],
    ['188', '188'],
  ])('reads "%s" as a distance', (distance, km) => {
    const line = [`Day 1: Trier > Metz (${km} km)`];
    expect(asLines([{ distance, from: 'Trier', to: 'Metz' }])).toEqual(line);
    expect(asLines([{ distance, route: ['Trier', 'Metz'] }])).toEqual(line);
  });

  it('keeps what is said about a distance', () => {
    const distance = '188 km on small roads';
    expect(asLines([{ distance, route: ['Trier', 'Metz'] }])).toEqual([
      'Day 1: Trier > Metz',
      `distance: ${distance}`,
    ]);
    expect(asLines([{ distance: 'far, 188', route: ['Trier', 'Metz'] }])[1]).toBe(
      'distance: far, 188',
    );
    const read = readItinerary(JSON.stringify([{ from: 'Trier', to: 'Metz', distance }]));
    expect(read).toMatchObject({ days: [{ km: 188 }], unread: [distance] });
  });

  it('takes the number a day has', () => {
    const route = ['Trier', 'Metz'];
    const lines = [
      { day: 2, route },
      { day: 'Day 3', route },
      { day: '4-6', rest: true },
      { route },
    ];
    expect(asLines(lines)).toEqual([
      'Day 2: Trier > Metz',
      'Day 3: Trier > Metz',
      'Day 4-6: Rest in ',
      'Day 4: Trier > Metz',
    ]);
    expect(asLines([{ day: 'Day 3: hills', route }])).toEqual([
      'Day 1: Trier > Metz',
      'day: Day 3: hills',
    ]);
  });

  it('knows no longer name for one of these', () => {
    expect(asLines([{ forest: 'Trier', to: 'Metz' }])).toEqual(['Day 1: Trier > Metz']);
    expect(asLines([{ restaurant: 'Trier', to: 'Metz' }])).toEqual(['Day 1: Trier > Metz']);
    expect(asLines([{ subtitle: 'Trier', titles: 'Metz' }])).toEqual(['Day 1: Trier > Metz']);
    const days = [{ places: ['Trier'], birthday: 1, daytime: 2 }];
    expect(asLines({ surname: 'A', names: 'B', days })).toEqual([
      'surname: A',
      'names: B',
      'Day 1: Trier',
      'birthday: 1',
      'daytime: 2',
    ]);
  });

  it('says what a day is called, and what a rest is for', () => {
    expect(asLines([{ day: 'Monday', rest: 'swim', places: ['Metz'] }])).toEqual([
      'Day 1: Rest in Metz',
      'day: Monday',
      'rest: swim',
    ]);
    expect(asLines({ trip: { days: [['Trier']] }, tip: 'Fill up' })).toEqual([
      'tip: Fill up',
      'Day 1: Trier',
    ]);
  });

  it('keeps everything else as text', () => {
    const answer = {
      season: { best: 'June' },
      days: [{ day: 1, places: ['Trier', 'Metz'], km: 'far', hours: 4, forests: ['Hunsrück'] }],
      count: 7,
    };
    expect(asLines(answer)).toEqual([
      'season: {"best":"June"}',
      'count: 7',
      'Day 1: Trier > Metz',
      'km: far',
      'hours: 4',
      'forests: ["Hunsrück"]',
    ]);
    expect(asLines([5, null])).toEqual(['Day 1: 5', 'Day 2: null']);
    expect(asLines({ name: 7, days: [['Trier']] })).toEqual(['name: 7', 'Day 1: Trier']);
  });

  it('keeps what stands around it, but for the fence', () => {
    expect(jsonAsLines('Here it is:\n```json\n[["Trier","Metz"]]\n```\nHave fun!')).toBe(
      'Here it is:\n\nDay 1: Trier > Metz\n\n```\nHave fun!',
    );
    expect(jsonAsLines('```a``` ```json\n\n[["Trier"]]')).toBe('```a``` \nDay 1: Trier\n');
    expect(jsonAsLines('Here: {"days":[["Trier"]]} Bye')).toBe('Here: \nDay 1: Trier\n Bye');
  });

  it.each([
    'Day 1: Trier > Metz',
    'Day 1 {not JSON}: Trier > Metz',
    '{"name":"Trip"}',
    '{}',
    '[]',
    '[',
    'null',
    '',
  ])('leaves "%s" as it is', (text) => {
    expect(jsonAsLines(text)).toBe(text);
  });

  it('is read as any other answer', () => {
    const text = '```json\n{"title":"Hills","days":[{"day":1,"stops":["Trier","Metz"]}]}\n```';
    expect(readItinerary(text)).toMatchObject({
      name: 'Hills',
      days: [{ places: ['Trier', 'Metz'] }],
      unread: [],
    });
  });
});
