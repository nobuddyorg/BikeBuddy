import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { tripToCalendar } from '../src/lib/calendarFile.js';
import { IDS, idAt, smallTrip } from './smallTrip.js';

const plan = (changes) => ({
  distances: new Map([[IDS.RIDE_OUT, 212]]),
  arrivals: new Map([[IDS.RIDE_OUT, [540, 605, 700, 1015]]]),
  dayLabel: (number) => `Day ${number}`,
  distanceLabel: (km) => `${km} km`,
  stamp: '2026-12-25T10:11:12.345Z',
  previous: [],
  ...changes,
});

/** As a calendar app reads it (RFC 5545): lines joined again, texts without their escapes. */
function eventsIn(calendar) {
  expect(calendar.endsWith('\r\n')).toBe(true);
  const lines = calendar.slice(0, -2).split('\r\n');
  for (const line of lines) {
    expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(line).not.toMatch(/\p{Cc}/u);
  }
  const unfolded = lines.join('\n').replace(/\n /g, '').split('\n');
  expect(unfolded[0]).toBe('BEGIN:VCALENDAR');
  expect(unfolded.at(-1)).toBe('END:VCALENDAR');
  const events = [];
  for (const line of unfolded) {
    expect(line).toContain(':');
    const [name, value] = [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1)];
    if (line === 'BEGIN:VEVENT') events.push({});
    else if (name !== 'END' && events.length > 0) {
      expect(events.at(-1)).not.toHaveProperty([name]);
      events.at(-1)[name] = value.replace(/\\([\\;,n])/g, (_, mark) =>
        mark === 'n' ? '\n' : mark,
      );
    }
  }
  return events;
}

describe('tripToCalendar', () => {
  it('writes rides and nights', () => {
    const { calendar, calendarSequence } = tripToCalendar(smallTrip(), plan());
    expect(calendar.split('BEGIN:VEVENT')[0]).toBe(
      [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//BikeBuddy//Trip//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'X-WR-CALNAME:To the Vosges',
        '',
      ].join('\r\n'),
    );
    expect(calendarSequence).toBe(4);
    const everyEvent = { DTSTAMP: '20261225T101112Z', SEQUENCE: '4', STATUS: 'CONFIRMED' };
    expect(eventsIn(calendar)).toEqual([
      {
        ...everyEvent,
        UID: `${IDS.RIDE_OUT}@trip`,
        DTSTART: '20270604T090000',
        DTEND: '20270604T165500',
        SUMMARY: 'Day 1: Trier – Hotel Sonne, 212 km',
        LOCATION: 'Hotel Sonne',
        DESCRIPTION: '10:05 Metz',
      },
      {
        ...everyEvent,
        UID: `${IDS.RIDE_HOME}@trip`,
        'DTSTART;VALUE=DATE': '20270606',
        'DTEND;VALUE=DATE': '20270607',
        SUMMARY: 'Day 3: Bakery – Trier',
        LOCATION: 'Trier',
      },
      {
        ...everyEvent,
        UID: `${IDS.HOTEL}-1@trip`,
        'DTSTART;VALUE=DATE': '20270604',
        'DTEND;VALUE=DATE': '20270606',
        TRANSP: 'TRANSPARENT',
        SUMMARY: 'Hotel Sonne',
        LOCATION: 'Beispielweg 1, Colmar',
        DESCRIPTION: '+33 0 00 00\nhttps://hotel.example/',
        URL: 'https://hotel.example/',
      },
    ]);
  });

  it('keeps the rider’s own time over midnight and over the change to summer time', () => {
    const days = smallTrip().days.filter(({ id }) => id !== IDS.REST);
    const { calendar } = tripToCalendar(
      smallTrip({ startDate: '2027-03-27', days }),
      plan({
        arrivals: new Map([[IDS.RIDE_OUT, [1380, 1445, 1450, 1500]]]),
      }),
    );
    const [ride, home, night] = eventsIn(calendar);
    expect([ride.DTSTART, ride.DTEND]).toEqual(['20270327T230000', '20270328T010000']);
    expect(ride.DESCRIPTION).toBe('00:05 Metz');
    expect(home['DTEND;VALUE=DATE']).toBe('20270329');
    expect(night['DTEND;VALUE=DATE']).toBe('20270328');
  });

  it('names the stops of a day without times, but none without a name', () => {
    const [first, ...others] = smallTrip().days;
    const stops = [
      ...first.stops,
      { id: 'x', name: '', lat: 1, lon: 1 },
      { id: 'y', name: 'Toul' },
    ];
    const trip = smallTrip({ days: [{ ...first, stops }, ...others] });
    const [ride] = eventsIn(tripToCalendar(trip, plan({ arrivals: new Map() })).calendar);
    expect(ride.DESCRIPTION).toBe('Metz\nToul');
  });

  it('names a day without a name by its number and its distance', () => {
    const { start, days, ...others } = smallTrip();
    const end = { kind: 'place', name: '', lat: 1, lon: 1 };
    const trip = { ...others, start: { ...start, name: '' }, days: [{ ...days[0], end }] };
    const summary = (distances) =>
      eventsIn(tripToCalendar(trip, plan({ distances })).calendar)[0].SUMMARY;

    expect(summary(new Map([[days[0].id, 120]]))).toMatch(/^[^,]*: 120[^,]*$/);
    expect(summary(new Map())).not.toMatch(/[:,]/);
  });

  it('writes no line for what a trip does not say', () => {
    const stays = smallTrip().stays.map(({ id, lat, lon }) => ({
      id,
      lat,
      lon,
      name: '',
      address: 'Weg 1',
    }));
    const [first, second] = smallTrip().days;
    const trip = smallTrip({
      name: '',
      stays,
      days: [{ ...first, lineId: IDS.LINE, stops: [], end: { kind: 'open' } }, second],
    });
    const { calendar } = tripToCalendar(trip, plan());
    const [ride, night] = eventsIn(calendar);
    expect(ride).not.toHaveProperty('LOCATION');
    expect(ride).not.toHaveProperty('DESCRIPTION');
    expect(night).toMatchObject({ SUMMARY: 'Weg 1', LOCATION: 'Weg 1' });
    expect(night).not.toHaveProperty('DESCRIPTION');
    expect(night).not.toHaveProperty('URL');
    expect(calendar).not.toContain('X-WR-CALNAME');
    const named = smallTrip({
      stays: stays.map((stay) => ({ ...stay, name: 'Inn', address: '' })),
    });
    expect(eventsIn(tripToCalendar(named, plan()).calendar)[2]).toMatchObject({
      SUMMARY: 'Inn',
      LOCATION: 'Inn',
    });
  });

  it('numbers the visits to one house', () => {
    const [hotel, other] = smallTrip().stays;
    const [first] = smallTrip().days;
    const days = [IDS.HOTEL, IDS.OTHER_HOTEL, IDS.HOTEL].map((stayId, index) => ({
      ...first,
      id: idAt(index),
      end: { kind: 'stay', stayId },
    }));
    const trip = smallTrip({ days, stays: [hotel, { ...other, name: 'Inn' }] });
    const events = eventsIn(tripToCalendar(trip, plan()).calendar).filter(({ TRANSP }) => TRANSP);
    expect(events.map(({ SUMMARY }) => SUMMARY)).toEqual(['Hotel Sonne', 'Inn', 'Hotel Sonne']);
    expect(events.map(({ UID }) => UID)).toEqual([
      `${IDS.HOTEL}-1@trip`,
      `${IDS.OTHER_HOTEL}-1@trip`,
      `${IDS.HOTEL}-2@trip`,
    ]);
  });

  it('needs a date', () => {
    expect(tripToCalendar(smallTrip({ startDate: undefined }), plan())).toEqual({
      refused: 'noDate',
    });
  });

  it('counts up with each change, and only then', () => {
    const first = tripToCalendar(smallTrip(), plan());
    const trip = smallTrip({ calendarSequence: first.calendarSequence });
    const again = tripToCalendar(
      trip,
      plan({ previous: first.entries, stamp: '2026-12-26T00:00:00Z' }),
    );
    expect(again.calendarSequence).toBe(4);
    expect(eventsIn(again.calendar)[0]).toMatchObject({
      SEQUENCE: '4',
      DTSTAMP: '20261226T000000Z',
    });
    const renamed = smallTrip({ ...trip, start: { ...trip.start, name: 'Konz' } });
    const changed = tripToCalendar(renamed, plan({ previous: first.entries }));
    expect(changed.calendarSequence).toBe(5);
    expect(eventsIn(changed.calendar).every(({ SEQUENCE }) => SEQUENCE === '5')).toBe(true);
  });

  it('keeps what tells a change, but no place, name or number', () => {
    const { entries } = tripToCalendar(smallTrip(), plan());
    const kept = JSON.stringify(entries);
    for (const text of ['Trier', 'Metz', 'Sonne', 'Colmar', '+33', 'hotel.example']) {
      expect(kept).not.toContain(text);
    }
    expect(entries[2]).toEqual({
      uid: `${IDS.HOTEL}-1@trip`,
      when: ['DTSTART;VALUE=DATE:20270604', 'DTEND;VALUE=DATE:20270606'],
      mark: expect.any(Number),
    });
    // An update of the app must not take all entries for changed ones.
    expect(entries[2].mark).toBe(3_438_532_493);
    const marks = (title) => {
      const [first] = smallTrip().days;
      return tripToCalendar(smallTrip({ days: [{ ...first, title }] }), plan()).entries[0].mark;
    };
    expect(new Set(['ac', 'ca', 'a', '🏍️', '🏕️'].map(marks)).size).toBe(5);
    expect(marks('x'.repeat(500))).toBe(marks('x'.repeat(500)));
    expect(Number.isSafeInteger(marks('x'.repeat(500)))).toBe(true);
    expect(marks('x'.repeat(500))).toBeGreaterThanOrEqual(0);
  });

  it('cancels once what is no longer in the trip', () => {
    const { entries } = tripToCalendar(smallTrip(), plan());
    const shorter = smallTrip({ days: smallTrip().days.slice(0, -1) });
    const next = tripToCalendar(shorter, plan({ previous: entries }));
    const cancelled = eventsIn(next.calendar).filter(({ STATUS }) => STATUS === 'CANCELLED');
    expect(cancelled).toMatchObject([
      { UID: `${IDS.RIDE_HOME}@trip`, 'DTSTART;VALUE=DATE': '20270606', SEQUENCE: '4' },
    ]);
    const last = tripToCalendar(shorter, plan({ previous: next.entries }));
    expect(last.calendar).not.toContain('CANCELLED');
  });

  it('writes any text so that it is read back, and never as a line of its own', () => {
    const [first, ...others] = smallTrip().days;
    const hostile = 'a\r\nEND:VEVENT\nBEGIN:VEVENT\rATTACH:x;y,z\\n\u0000\u0007';
    const text = fc.oneof(
      fc.constant(hostile),
      fc.string({ unit: 'grapheme', maxLength: 200 }),
      fc.string({ maxLength: 200 }),
    );
    fc.assert(
      fc.property(text, (title) => {
        const trip = smallTrip({ days: [{ ...first, title: `${title}ä🏍️` }, ...others] });
        const events = eventsIn(tripToCalendar(trip, plan()).calendar);
        expect(events).toHaveLength(3);
        const written = title.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, '');
        expect(events[0].SUMMARY).toBe(`Day 1: ${written}ä🏍️, 212 km`);
      }),
    );
  });

  it('folds a line at its 75th byte, never within a character', () => {
    const [first] = smallTrip().days;
    const linesOf = (title) =>
      tripToCalendar(
        smallTrip({ days: [{ ...first, title }] }),
        plan({ distances: new Map() }),
      ).calendar.split('\r\n');
    const head = 'SUMMARY:Day 1: ';
    expect(linesOf('x'.repeat(60))).toContain(head + 'x'.repeat(60));
    const [, second] = [0, 1].map((offset) => {
      const lines = linesOf('x'.repeat(61));
      return lines[lines.indexOf(head + 'x'.repeat(60)) + offset];
    });
    expect(second).toBe(' x');
    const accented = linesOf(`${'x'.repeat(59)}ä${'y'.repeat(75)}`);
    const at = accented.indexOf(head + 'x'.repeat(59));
    expect(accented.slice(at + 1, at + 3)).toEqual([` ä${'y'.repeat(72)}`, ' yyy']);
  });
});
