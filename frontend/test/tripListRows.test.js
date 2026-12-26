import { describe, it, expect } from 'vitest';
import { tripListRows } from '../src/lib/tripListRows.js';
import { DAY_IDS, STAY_IDS, TRIP_BODY } from './trips.js';

const { d1, d2, d3, d4, d5, d6 } = DAY_IDS;
const { W, C, T } = STAY_IDS;

const at = (stayId) => ({ kind: 'stay', stayId });
const withDays = (changes) => ({
  ...TRIP_BODY,
  days: TRIP_BODY.days.map((day) => ({ ...day, ...changes[day.id] })),
});
const TELLS = {
  day: ({ reading }) => `day ${reading.day.id} ${reading.kind}`,
  rests: ({ dayIds }) => `rests ${dayIds.join(' ')}`,
  night: ({ dayId, end, nights, restCount }) =>
    `night ${dayId} ${end.stayId ?? end.kind} ${nights} ${restCount}`,
  skipped: ({ day }) => `skipped ${day.id}`,
};
const told = (trip, selectedDayId = '') =>
  tripListRows(trip, { selectedDayId }).map((row) => TELLS[row.kind](row));

describe('the rows of a trip', () => {
  it('have each hotel once, behind the day it is reached', () => {
    expect(told(TRIP_BODY)).toEqual([
      `day ${d1} ride`,
      `night ${d1} ${W} 1 0`,
      `day ${d2} ride`,
      `night ${d2} ${C} 3 1`,
      `rests ${d3}`,
      `day ${d4} loop`,
      `day ${d5} ride`,
      `night ${d5} ${T} 1 0`,
      `day ${d6} ride`,
    ]);
  });

  it('join days of rest in a row', () => {
    const rests = withDays({ [d4]: { stops: [] } });
    expect(told(rests)).toContain(`rests ${d3} ${d4}`);
    expect(told(rests)).toHaveLength(8);
  });

  it('stand alone once something was ridden on them', () => {
    const rests = withDays({ [d3]: { tourIds: ['ride'] }, [d4]: { stops: [] } });
    expect(told(rests)).toContain(`rests ${d4}`);
    expect(told(rests)).toContain(`day ${d3} rest`);
  });

  it('open the selected day of rest, and keep the others together', () => {
    const rests = withDays({ [d4]: { stops: [] }, [d5]: { end: at(C) } });
    expect(told(rests, d4).slice(4, 7)).toEqual([`rests ${d3}`, `day ${d4} rest`, `rests ${d5}`]);
    expect(told(rests, d3).slice(4, 6)).toEqual([`day ${d3} rest`, `rests ${d4} ${d5}`]);
  });

  it('leave a day of rest by itself that has a title or a note', () => {
    for (const change of [{ title: 'Market' }, { note: 'Laundry' }]) {
      expect(told(withDays({ [d3]: change }))).toContain(`day ${d3} rest`);
    }
    expect(told(withDays({ [d3]: { title: ' ', note: ' ' } }))).toContain(`rests ${d3}`);
  });

  it('may begin with a day at home', () => {
    const home = { kind: 'start' };
    const atHome = withDays({ [d1]: { stops: [], end: home }, [d2]: { stops: [], end: home } });
    expect(told(atHome)[0]).toBe(`rests ${d1} ${d2}`);
  });

  it('keep a skipped day at its place, without a night of its own', () => {
    expect(told(withDays({ [d5]: { skipped: true } })).slice(6)).toEqual([
      `skipped ${d5}`,
      `day ${d6} ride`,
    ]);
  });

  it('ask for a night that is open, also at the end of the trip', () => {
    const open = { end: { kind: 'open' } };
    expect(told(withDays({ [d1]: open }))[1]).toBe(`night ${d1} open 1 0`);
    expect(told(withDays({ [d6]: open })).at(-1)).toBe(`night ${d6} open 1 0`);
  });

  it('have no night at home nor where the trip ends, but one at a place on the way', () => {
    const place = { end: { kind: 'place', name: 'Lake', lat: 47.5, lon: 8 } };
    expect(told(withDays({ [d1]: { end: { kind: 'start' } } }))[1]).toBe(`day ${d2} ride`);
    expect(told(withDays({ [d1]: place }))[1]).toBe(`night ${d1} place 1 0`);
    expect(told(withDays({ [d6]: place })).at(-1)).toBe(`day ${d6} ride`);
    expect(told(withDays({ [d5]: place, [d6]: { skipped: true } })).at(-2)).toBe(`day ${d5} ride`);
  });
});
