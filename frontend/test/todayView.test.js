import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { daySchedules } from '../src/lib/dayTimes.js';
import { distanceKm } from '../src/lib/earthDistance.js';
import { isUnderWay, placesAhead, scheduleNow, todayView } from '../src/lib/todayView.js';
import { DAY_IDS, STAY_IDS, STOP_IDS, TRIP_BODY } from './trips.js';

const { d1, d2, d3, d4, d6 } = DAY_IDS;
const { b, c } = STOP_IDS;
const START = { lat: 49.037, lon: 7.946 };
const HAUT_BARR = { lat: 48.7246, lon: 7.339 };
const SAINTE_ODILE = { lat: 48.4373, lon: 7.4049 };
const COLMAR = { lat: 48.0794, lon: 7.3585 };
/** Day 2: an hour to the first stop, half an hour to the second, 70 minutes to the hotel. */
const ROUTE = {
  routeId: 'two',
  distanceKm: 160,
  durationSeconds: 9600,
  checkpoints: [
    { pointIndex: 0, km: 0, seconds: 0 },
    { pointIndex: 1, km: 60, seconds: 3600 },
    { pointIndex: 2, km: 90, seconds: 5400 },
    { pointIndex: 3, km: 160, seconds: 9600 },
  ],
};
const estimatedKm = (from, to) => distanceKm(from, to) * 1.35;
const FULL_HOUR = 60;
const MINUTES_PER_KM = FULL_HOUR / 55;

const withDay = (dayId, changes, trip = TRIP_BODY) => ({
  ...trip,
  days: trip.days.map((day) => (day.id === dayId ? { ...day, ...changes } : day)),
});
/** Day 2 without breaks, as these change. */
const secondDay = (changes = {}, trip = TRIP_BODY) =>
  withDay(d2, { breakMinutes: 0, ...changes }, trip);

function view(trip, { date = '2027-06-04', minute = 480, route = ROUTE, ...rest } = {}) {
  const routes = new Map([[d2, { routeId: 'two', route }]]);
  const schedules = daySchedules(trip, routes);
  return todayView({ trip, routes, schedules, now: { date, minute }, ...rest });
}
const phaseAt = (trip, now) => {
  const { phase, dayId, number, startsInDays } = view(trip, now);
  return { phase, dayId, number, startsInDays };
};

describe('the day the rider is on', () => {
  it('is none without a date', () => {
    expect(view({ ...TRIP_BODY, startDate: undefined })).toBeUndefined();
  });

  it('is none by a clock that is years off, at any hour', () => {
    for (const minute of [60, 480]) expect(view(TRIP_BODY, { date: '', minute })).toBeUndefined();
  });

  it('is none if every day is skipped', () => {
    const days = TRIP_BODY.days.map((day) => ({ ...day, skipped: true }));
    expect(view({ ...TRIP_BODY, days })).toBeUndefined();
  });

  it('is the first before the trip, with the days until then', () => {
    const before = { phase: 'before', dayId: d1, number: 1 };
    expect(phaseAt(TRIP_BODY, { date: '2027-06-02' })).toEqual({ ...before, startsInDays: 1 });
    expect(phaseAt(TRIP_BODY, { date: '2027-05-30' })).toEqual({ ...before, startsInDays: 4 });
  });

  it('is the one of the date', () => {
    const at = (date) => phaseAt(TRIP_BODY, { date });
    expect(at('2027-06-03')).toEqual({ phase: 'riding', dayId: d1, number: 1, startsInDays: 0 });
    expect(at('2027-06-05')).toEqual({ phase: 'rest', dayId: d3, number: 3, startsInDays: 0 });
    expect(at('2027-06-06')).toEqual({ phase: 'riding', dayId: d4, number: 4, startsInDays: 0 });
  });

  it('is the last once the trip is over', () => {
    const over = { phase: 'over', dayId: d6, number: 6, startsInDays: 0 };
    expect(phaseAt(TRIP_BODY, { date: '2027-06-09' })).toEqual(over);
    expect(phaseAt(TRIP_BODY, { date: '2028-01-01' })).toEqual(over);
  });

  it('is still that of the evening before 04:00', () => {
    const at = (date, minute) => phaseAt(TRIP_BODY, { date, minute });
    expect(at('2027-06-05', 239).number).toBe(2);
    expect(at('2027-06-05', 240).number).toBe(3);
    expect(at('2027-06-03', 0)).toEqual({ phase: 'before', dayId: d1, number: 1, startsInDays: 1 });
    expect(at('2027-06-09', 100)).toMatchObject({ phase: 'riding', dayId: d6 });
  });

  it('leaves out days that are skipped', () => {
    const trip = withDay(d1, { skipped: true });
    const { phase, dayId, number, count } = view(trip, { date: '2027-06-03' });
    expect({ phase, dayId, number, count }).toEqual({
      phase: 'riding',
      dayId: d2,
      number: 1,
      count: 5,
    });
  });

  it('says whether it is the last, and whether the night is open', () => {
    const at = (trip, date) => {
      const { count, isLastDay, isEndOpen } = view(trip, { date });
      return { count, isLastDay, isEndOpen };
    };
    expect(at(TRIP_BODY, '2027-06-07')).toEqual({ count: 6, isLastDay: false, isEndOpen: false });
    expect(at(TRIP_BODY, '2027-06-08')).toEqual({ count: 6, isLastDay: true, isEndOpen: false });
    const open = secondDay({ end: { kind: 'open' } });
    expect(at(open, '2027-06-04')).toEqual({ count: 6, isLastDay: false, isEndOpen: true });
  });

  it('has nothing ahead unless it is ridden', () => {
    for (const date of ['2027-06-01', '2027-06-05', '2027-06-20']) {
      const today = view(TRIP_BODY, { date });
      expect(today.stops).toEqual([]);
      expect(Object.keys(today)).not.toEqual(expect.arrayContaining(['next']));
      expect(placesAhead(today)).toEqual([]);
    }
  });
});

it('a trip is under way from its first day to its last', () => {
  const at = (date) => isUnderWay(view(TRIP_BODY, { date }));
  const dates = ['2027-06-02', '2027-06-03', '2027-06-05', '2027-06-08', '2027-06-09'];
  expect(dates.map(at)).toEqual([false, true, true, true, false]);
});

describe('the next stop', () => {
  it('is the first one, by the route and as it was planned while nothing is ticked', () => {
    const { from, next, end, stops } = view(secondDay());
    expect(from).toEqual(START);
    expect(next).toEqual({
      ...{ stopId: b, name: 'Château du Haut-Barr', ...HAUT_BARR },
      ...{ km: 60, arriveMinute: 600, isEstimate: false },
    });
    expect(end).toEqual({
      ...{ stopId: '', name: 'Hotel on the Canal', ...COLMAR },
      ...{ km: 70, arriveMinute: 700, isEstimate: false },
    });
    expect(stops).toEqual([
      { stopId: b, name: 'Château du Haut-Barr', ...HAUT_BARR, state: 'open', arriveMinute: 600 },
      { stopId: c, name: 'Mont Sainte-Odile', ...SAINTE_ODILE, state: 'open', arriveMinute: 630 },
    ]);
  });

  it('is reached later by whoever has not left in time', () => {
    const arrival = (minute) => view(secondDay(), { minute }).next.arriveMinute;
    expect(arrival(599)).toBe(600);
    expect(arrival(600)).toBe(660);
    expect(arrival(720)).toBe(780);
  });

  it('counts from now once a stop is ticked', () => {
    const { from, next, end, stops } = view(secondDay({ done: [b] }), { minute: 500 });
    expect(from).toEqual(HAUT_BARR);
    expect(next).toMatchObject({ stopId: c, km: 30, arriveMinute: 530, isEstimate: false });
    expect(end).toMatchObject({ km: 70, arriveMinute: 600 });
    expect(stops.map(({ state }) => state)).toEqual(['done', 'open']);
    expect(stops[0]).not.toHaveProperty('arriveMinute');
  });

  it('is the end of the day once all are ticked', () => {
    const { next, end } = view(secondDay({ done: [b, c] }), { minute: 610 });
    expect(next).toEqual(end);
    expect(next).toMatchObject({ stopId: '', km: 70, arriveMinute: 680, isEstimate: false });
  });

  it('takes breaks and visits along, but not the visit where the rider is', () => {
    const [first, second] = TRIP_BODY.days[1].stops;
    const stops = [
      { ...first, visitMinutes: 10 },
      { ...second, visitMinutes: 40 },
    ];
    expect(view(secondDay({ stops })).end.arriveMinute).toBe(750);
    expect(view(secondDay({ stops, done: [b] }), { minute: 600 }).end.arriveMinute).toBe(740);
    // Two hours after the start, so between the second stop and the hotel.
    const withBreaks = withDay(d2, { breakMinutes: 20 });
    expect(view(withBreaks).end.arriveMinute).toBe(720);
  });

  it('leaves when the day does, or else the trip', () => {
    expect(view(secondDay({ departMinute: 600 })).next.arriveMinute).toBe(660);
  });

  it('is reached after midnight', () => {
    const late = secondDay({ done: [b, c] });
    const { next } = view(late, { date: '2027-06-05', minute: 30 });
    expect(next.arriveMinute).toBe(24 * 60 + 30 + 70);
  });
});

describe('a way that is no part of the route', () => {
  const minutesFor = (km) => Math.round(km * MINUTES_PER_KM);

  it('is estimated from the last stop that was ticked past one that is left out', () => {
    const { from, next, stops } = view(secondDay({ skippedStops: [b] }));
    const km = estimatedKm(START, SAINTE_ODILE);
    expect(from).toEqual(START);
    expect(next).toMatchObject({
      ...{ stopId: c, km, isEstimate: true },
      arriveMinute: 540 + minutesFor(km),
    });
    expect(stops[0]).toMatchObject({ state: 'skipped' });
    expect(stops[0]).not.toHaveProperty('arriveMinute');
  });

  it('leads straight to the hotel once the rest is left out', () => {
    const { next, end } = view(secondDay({ done: [b], skippedStops: [c] }), { minute: 700 });
    const km = estimatedKm(HAUT_BARR, COLMAR);
    expect(next).toEqual(end);
    expect(next).toMatchObject({ km, isEstimate: true, arriveMinute: 700 + minutesFor(km) });
  });

  it('goes back to a stop that was passed', () => {
    const { from, next, end } = view(secondDay({ done: [c] }), { minute: 600 });
    expect(from).toEqual(SAINTE_ODILE);
    expect(next).toMatchObject({
      stopId: b,
      isEstimate: true,
      km: estimatedKm(SAINTE_ODILE, HAUT_BARR),
    });
    expect(end).toMatchObject({ isEstimate: true, km: estimatedKm(HAUT_BARR, COLMAR) });
  });

  it('is estimated while the route is not known, with the visits', () => {
    const [first, second] = TRIP_BODY.days[1].stops;
    const stops = [{ ...first, visitMinutes: 45 }, second];
    const { next, end } = view(secondDay({ stops }), { route: null });
    const legs = [
      estimatedKm(START, HAUT_BARR),
      estimatedKm(HAUT_BARR, SAINTE_ODILE),
      estimatedKm(SAINTE_ODILE, COLMAR),
    ];
    const minutes = (legs[0] + legs[1] + legs[2]) * MINUTES_PER_KM + 45;
    expect(next).toMatchObject({ km: legs[0], isEstimate: true });
    expect(end).toMatchObject({ km: legs[2], arriveMinute: Math.round(540 + minutes) });
  });

  it('is estimated along a line that knows nothing of the stops', () => {
    const [first, , , last] = ROUTE.checkpoints;
    const route = { ...ROUTE, checkpoints: [first, last] };
    expect(view(secondDay(), { route }).next).toMatchObject({ isEstimate: true });
  });

  it('is as far as it was found to be', () => {
    const asked = [];
    const wayBetween = (ends) => {
      asked.push(ends);
      return { distanceKm: 71.5, durationSeconds: 4500 };
    };
    const trip = secondDay({ done: [b], skippedStops: [c] });
    expect(view(trip, { minute: 700, wayBetween }).next).toMatchObject({
      ...{ km: 71.5, arriveMinute: 775, isEstimate: false },
    });
    expect(asked).toEqual([{ from: expect.objectContaining(HAUT_BARR), to: COLMAR }]);
  });
});

it('whatever is ticked or skipped, the way ahead leads over what is left, one place after the other', () => {
  const [{ stops }] = TRIP_BODY.days.slice(1);
  const states = fc.constantFrom('open', 'done', 'skipped');
  const minutes = fc.integer({ min: 240, max: 1439 });
  const isKnown = fc.boolean();
  fc.assert(
    fc.property(fc.tuple(states, states), minutes, isKnown, (wanted, minute, hasRoute) => {
      const idsOf = (state) =>
        stops.filter((_, index) => wanted[index] === state).map(({ id }) => id);
      const trip = secondDay({ done: idsOf('done'), skippedStops: idsOf('skipped') });
      const { stops: shown, next, end } = view(trip, { minute, route: hasRoute ? ROUTE : null });
      expect(shown.map(({ state }) => state)).toEqual(wanted);
      const left = shown.filter(({ state }) => state === 'open');
      expect(next.stopId).toBe(left[0]?.stopId ?? '');
      const arrivals = [...left, end].map(({ arriveMinute }) => arriveMinute);
      expect(arrivals).toEqual(arrivals.toSorted((one, other) => one - other));
      expect(arrivals[0]).toBeGreaterThanOrEqual(minute);
      expect(next.km).toBeGreaterThan(0);
    }),
  );
});

describe('a day that is not fully known', () => {
  it('has no figures while nobody knows where it starts', () => {
    const trip = secondDay({}, withDay(d1, { end: { kind: 'open' } }));
    const { from, next, end, stops } = view(trip, { route: null });
    expect(from).toBeUndefined();
    expect(next).toEqual({ stopId: b, name: 'Château du Haut-Barr', ...HAUT_BARR });
    expect(end).toEqual({ stopId: '', name: 'Hotel on the Canal', ...COLMAR });
    expect(stops[0]).not.toHaveProperty('arriveMinute');
  });

  it('has them from the first stop on that is ticked', () => {
    const trip = secondDay({ done: [b] }, withDay(d1, { end: { kind: 'open' } }));
    const { from, next } = view(trip, { route: null, minute: 600 });
    expect(from).toEqual(HAUT_BARR);
    const km = estimatedKm(HAUT_BARR, SAINTE_ODILE);
    expect(next).toMatchObject({ km, arriveMinute: 600 + Math.round(km * MINUTES_PER_KM) });
  });

  it('leads nowhere once all stops are behind and the night is open', () => {
    const open = { end: { kind: 'open' } };
    const before = view(secondDay(open), { route: null });
    expect(before.next.stopId).toBe(b);
    expect(before).not.toHaveProperty('end');
    const after = view(secondDay({ ...open, done: [b, c] }), { route: null });
    expect(after).not.toHaveProperty('next');
    expect(after.isEndOpen).toBe(true);
  });

  it('leads nowhere on an open day without a stop', () => {
    const today = view(secondDay({ end: { kind: 'open' }, stops: [] }), { route: null });
    expect(today).toMatchObject({ phase: 'riding', stops: [], isEndOpen: true });
    expect(today).not.toHaveProperty('next');
  });

  it('ends at home, at a place with a name, or at one without', () => {
    const endOf = (end) => view(secondDay({ end })).end;
    expect(endOf({ kind: 'start' })).toMatchObject({ name: 'Frankfurt am Main', lat: 50.1109 });
    expect(endOf({ kind: 'place', name: 'Hut', lat: 48, lon: 7 })).toMatchObject({ name: 'Hut' });
    expect(endOf({ kind: 'place', lat: 48, lon: 7 })).toMatchObject({ name: '', lat: 48, lon: 7 });
    expect(endOf({ kind: 'stay', stayId: STAY_IDS.C }).name).toBe('Hotel on the Canal');
  });
});

describe('a place that only shapes the road', () => {
  const [first, second] = TRIP_BODY.days[1].stops;
  const stops = [{ ...first, through: true }, second];

  it('is no stop, and the route leads over it', () => {
    const { stops: shown, next } = view(secondDay({ stops }));
    expect(shown.map(({ stopId }) => stopId)).toEqual([c]);
    expect(next).toMatchObject({ stopId: c, km: 90, arriveMinute: 630, isEstimate: false });
  });

  it('counts as no place the rider has been to', () => {
    expect(view(secondDay({ stops, done: [b] })).from).toEqual(START);
  });
});

describe('what a navigation app is to lead to', () => {
  it('is each stop that is left, and the end of the day', () => {
    expect(placesAhead(view(secondDay()))).toEqual([HAUT_BARR, SAINTE_ODILE, COLMAR]);
    expect(placesAhead(view(secondDay({ done: [b] })))).toEqual([SAINTE_ODILE, COLMAR]);
    expect(placesAhead(view(secondDay({ skippedStops: [b, c] })))).toEqual([COLMAR]);
  });

  it('ends at the last stop while the night is open', () => {
    const trip = secondDay({ end: { kind: 'open' }, skippedStops: [b] });
    expect(placesAhead(view(trip))).toEqual([SAINTE_ODILE]);
  });
});

describe('the times of the day as it is ridden', () => {
  /** When the rides of day 2 begin and end, which was to begin at 09:00. */
  function ridesNow(changes, { minute, ...rest }) {
    const trip = secondDay({ departMinute: 540, ...changes });
    const schedule = daySchedules(trip, new Map([[d2, { routeId: 'two', route: ROUTE }]])).get(d2);
    const { parts, arrivals } = scheduleNow(view(trip, { minute, ...rest }), schedule);
    return { rides: parts.map(({ fromMinute, toMinute }) => [fromMinute, toMinute]), arrivals };
  }

  it('are the planned ones until the rider is late', () => {
    const planned = {
      rides: [
        [540, 600],
        [600, 630],
        [630, 700],
      ],
      arrivals: [540, 600, 630, 700],
    };
    expect(ridesNow({}, { minute: 480 })).toEqual(planned);
    expect(ridesNow({}, { minute: 599 })).toEqual(planned);
  });

  it('are later by as much as the rider is', () => {
    expect(ridesNow({}, { minute: 720 }).rides).toEqual([
      [720, 780],
      [780, 810],
      [810, 880],
    ]);
  });

  it('go on from now at the stop that was ticked, also before it was time', () => {
    expect(ridesNow({ done: [b] }, { minute: 480 }).rides).toEqual([
      [420, 480],
      [480, 510],
      [510, 580],
    ]);
  });

  it('are the planned ones without an end', () => {
    const schedule = { parts: [], arrivals: [540, 600] };
    expect(scheduleNow({}, schedule)).toEqual(schedule);
  });
});
