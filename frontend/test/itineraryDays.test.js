import { describe, it, expect } from 'vitest';

import { readItinerary } from '../src/lib/itineraryText.js';
import { day, placesIn } from './itinerary.setup.js';

describe('a day named twice', () => {
  const ways = 'Day 1: Trier > Metz\nDay 2: Metz > Nancy';

  it('is no day more in a summary', () => {
    const summary = ['Day 1: 120 km, 3 h', 'Day 2: Metz > Nancy (90 km)', 'Day 2'];
    expect(readItinerary(`${ways}\n${summary.join('\n')}`)).toMatchObject({
      days: [day({ places: ['Trier', 'Metz'] }), day({ places: ['Metz', 'Nancy'] })],
      unread: summary,
    });
  });

  it('has the stops of the text below an overview', () => {
    const { days, unread } = readItinerary(
      `Day 1: Hills: Trier > Metz (90 km)\nDay 2: Metz > Nancy\nDay 1 (Friday): Trier > Trittenheim > Metz\nDay 2: Metz > Nancy`,
    );
    expect(days).toEqual([
      day({ places: ['Trier', 'Trittenheim', 'Metz'], km: 90 }),
      day({ places: ['Metz', 'Nancy'] }),
    ]);
    expect(unread).toEqual(['Friday', 'Hills', 'Trier > Metz', 'Day 2: Metz > Nancy']);
    expect(readItinerary('Day 1: A > B (9 km)\nDay 1: A > C > B (8 km)')).toMatchObject({
      days: [{ km: 8 }],
      unread: ['A > B', '9 km'],
    });
  });

  it('rests as often as it was said first', () => {
    const rest = 'Day 1: Trier > Metz\nDays 2-3: Rest in Metz\nDays 2-3: Rest';
    expect(readItinerary(rest)).toMatchObject({
      days: [{}, { isRest: true, places: ['Metz'] }, { isRest: true, places: ['Metz'] }],
      unread: ['Days 2-3: Rest'],
    });
  });

  it('has its way from the text below where an overview names no more than a region', () => {
    const wanted = [
      day({ places: ['Trier', 'Metz'], km: 90 }),
      day({ places: ['Metz', 'Toul', 'Nancy'] }),
    ];
    const overview = 'Day 1: Mosel (90 km)\nDay 2: Lorraine\n';
    for (const below of [
      'Day 1: Trier > Metz\nDay 2: Metz > Toul > Nancy',
      'Day 1\nTrier > Metz\nDay 2:\nMetz\nToul\nNancy',
    ]) {
      const { days, unread } = readItinerary(overview + below);
      expect(days).toEqual(wanted);
      expect(unread).toEqual(['Mosel', 'Lorraine']);
    }
    expect(readItinerary('Day 1: 90 km\nDay 1: Trier').days).toEqual([
      day({ places: ['Trier'], km: 90 }),
    ]);
    expect(readItinerary('Day 1: 90 km\nDay 1: Rest in Trier').days).toEqual([
      day({ places: ['Trier'], isRest: true, km: 90 }),
    ]);
    expect(placesIn('Day 1: Trier\nDay 2: Metz\nDay 1: Trier\nDay 2: Nancy')).toEqual([
      ...[['Trier'], ['Metz'], ['Nancy']],
    ]);
  });

  it('gives all its lines back where it says no more', () => {
    const again = ['Day 1 (Friday)', 'by the river', 'Trier > Metz (90 km)'];
    const { days, unread } = readItinerary(`Trip: Hills\n${ways}\n${again.join('\n \n\n""\n')}`);
    expect(days).toHaveLength(2);
    expect(unread).toEqual(again);
  });

  it('rests or rides, whichever is said of it', () => {
    expect(readItinerary('Day 1: Rest\nDay 1: Rest in Metz').days).toEqual([
      day({ isRest: true, places: ['Metz'] }),
    ]);
    expect(readItinerary('Day 1: Rest\nDay 1: Trier > Metz').days).toHaveLength(2);
    expect(readItinerary('Day 1: Trier > Metz\nDay 1: Rest')).toMatchObject({
      days: [{ isRest: false }],
      unread: ['Day 1: Rest'],
    });
  });

  it('counts once, however long the trip', () => {
    const all = Array.from({ length: 42 }, (_, index) => `Day ${index + 1}: Trier > Metz`);
    const below = all.map((line) => line.replace('Metz', 'Toul > Metz'));
    const { days } = readItinerary([...all, ...below].join('\n'));
    expect(days).toHaveLength(42);
    expect(days.every(({ places }) => places.length === 3)).toBe(true);
  });

  it('is another one where it leads elsewhere, as in a second week', () => {
    expect(placesIn(`${ways}\nDay 1: Nancy > Metz\nDay 2: Metz > Trier`)).toEqual([
      ...[
        ['Trier', 'Metz'],
        ['Metz', 'Nancy'],
        ['Nancy', 'Metz'],
        ['Metz', 'Trier'],
      ],
    ]);
    expect(placesIn('Day 1: Trier > Metz\nDay 1: Trier > Nancy')).toHaveLength(2);
    expect(placesIn('Day 1: Trier > Metz\nDay 1: Nancy > Metz')).toHaveLength(2);
    expect(placesIn('Day 1: Ab > C\nDay 1: A > Bc')).toHaveLength(2);
  });
});

describe('a day left out', () => {
  it('is a day of rest that nobody wrote, or all others would have a wrong date', () => {
    const { days, unread } = readItinerary('Day 1: Trier > Metz\nDay 4: Metz > Nancy');
    const rest = day({ isRest: true, isWritten: false });
    expect(days).toEqual([
      ...[day({ places: ['Trier', 'Metz'] }), rest, rest, day({ places: ['Metz', 'Nancy'] })],
    ]);
    expect(unread).toEqual([]);
    expect(days[1].places).not.toBe(days[2].places);
  });

  it('is taken in where it belongs when it comes later', () => {
    const text =
      'Day 1: Trier > Metz\nDay 4: Toul > Trier\nDay 3: Nancy > Toul\nDay 2: Metz > Nancy';
    expect(placesIn(text)).toEqual([
      ...[
        ['Trier', 'Metz'],
        ['Metz', 'Nancy'],
        ['Nancy', 'Toul'],
        ['Toul', 'Trier'],
      ],
    ]);
    expect(
      readItinerary('Day 1: Trier > Metz\nDay 3: Metz > Trier\nDay 2 (Sat): Rest'),
    ).toMatchObject({
      days: [{}, day({ isRest: true }), {}],
      unread: ['Sat'],
    });
  });

  it('is none before the first, nor behind a rest of several days', () => {
    expect(readItinerary('Day 3: Trier > Metz').days).toHaveLength(1);
    expect(readItinerary('Day 1-3: Rest in Metz\nDay 4: Metz > Trier').days).toHaveLength(4);
    expect(readItinerary('Day 1-3: Trier > Metz\nDay 4: Metz > Trier').days).toHaveLength(2);
  });

  it('has its number behind a slash, where another one may tell how many days there are', () => {
    const rest = 'Day 1: Trier > Metz\nDay 2/3: Rest in Metz\nDay 4: Metz > Trier';
    expect(readItinerary(rest)).toMatchObject({
      days: [{}, { isRest: true, places: ['Metz'] }, { isRest: true, places: [] }, {}],
      unread: ['/3'],
    });
    expect(readItinerary('Day 1/12: Trier > Metz\nDay 2 / 12: Rest')).toMatchObject({
      days: [day({ places: ['Trier', 'Metz'] }), { isRest: true }],
      unread: ['/12', '/ 12'],
    });
    expect(readItinerary('Day 1/123: Trier > Metz')).toMatchObject({
      days: [{ title: '123' }],
      unread: [],
    });
  });

  it('counts among the most a trip holds', () => {
    const last = (number) => readItinerary(`Day 1: Trier > Metz\nDay ${number}: Metz > Trier`);
    expect(last(42).days).toHaveLength(42);
    expect(last(43)).toMatchObject({ days: [{}], unread: ['Day 43: Metz > Trier'] });
    const beyond = 'Day 43\nMetz > Trier';
    expect(readItinerary(`Day 1: Trier > Metz\n${beyond}`)).toMatchObject({
      days: [{}],
      unread: beyond.split('\n'),
    });
  });
});

describe('days that do not follow each other', () => {
  it('names a day that starts elsewhere', () => {
    const startsElsewhere = (text) => readItinerary(text).days.map((each) => each.startsElsewhere);
    expect(startsElsewhere('Day 1: Trier > Metz\nDay 2: Nancy > Toul')).toEqual([false, true]);
    expect(startsElsewhere('Day 1: Trier > Metz\nDay 2: Mainz > Toul')).toEqual([false, true]);
    expect(startsElsewhere('Day 1: Trier > Metz, FR\nDay 2: METZ > Toul')).toEqual([false, false]);
    expect(startsElsewhere('Day 1: Trier > Gießen\nDay 2: Giessen > Fulda')).toEqual([
      false,
      false,
    ]);
    expect(startsElsewhere('Day 1: Trier > Metz\nDay 2: Rest in Nancy')).toEqual([false, true]);
  });

  it('knows one place alone for the end of a day, and looks past a day without places', () => {
    const startsElsewhere = (text) => readItinerary(text).days.map((each) => each.startsElsewhere);
    expect(startsElsewhere('Day 1: Trier > Metz\nDay 2: Nancy')).toEqual([false, false]);
    expect(startsElsewhere('Day 1: Trier > Metz\nDay 2: Rest\nDay 3: Nancy > Toul')).toEqual([
      false,
      false,
      true,
    ]);
  });
});
