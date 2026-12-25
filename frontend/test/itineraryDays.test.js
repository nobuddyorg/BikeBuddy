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
  });
});

describe('a day left out', () => {
  it('is a day of rest, or all others would have a wrong date', () => {
    const { days, unread } = readItinerary('Day 1: Trier > Metz\nDay 4: Metz > Nancy');
    const rest = day({ isRest: true });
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

  it('counts among the most a trip holds', () => {
    const last = (number) => readItinerary(`Day 1: Trier > Metz\nDay ${number}: Metz > Trier`);
    expect(last(42).days).toHaveLength(42);
    expect(last(43)).toMatchObject({ days: [{}], unread: ['Day 43: Metz > Trier'] });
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
