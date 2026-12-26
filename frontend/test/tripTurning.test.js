import { describe, it, expect } from 'vitest';
import { reverseTrip } from '../src/lib/tripTurning.js';
import { dayEnds, dayKind } from '../src/lib/tripDays.js';
import { applied, expectSkipped, idMaker, outline } from './trips.setup.js';
import { DAY_IDS, STAY_IDS, STOP_IDS, TRIP_BODY, TRIP_LINE_ID, fullTripBody } from './trips.js';

const { d1, d2, d3, d4, d5, d6 } = DAY_IDS;
const { W, T } = STAY_IDS;
const { a, b, c } = STOP_IDS;
const CAMP = { name: 'Camp', lat: 48, lon: 8 };
const HARBOUR = { name: 'Harbour', lat: 43.1, lon: 5.9 };

const withDays = (changes, trip = TRIP_BODY) => ({
  ...trip,
  days: trip.days.map((day) => ({ ...day, ...changes[day.id] })),
});
const turned = (trip) => applied(trip, reverseTrip(trip));
const endingAt = (end) => withDays({ [d6]: { end } });
const nightAt = (stayId) => ({ kind: 'stay', stayId });

describe('a trip turned round', () => {
  it('rides every day the other way', () => {
    const trip = turned(TRIP_BODY);

    expect(outline(trip)).toEqual([
      'd6: f > T',
      'd5:  > C',
      'd4: e > C',
      'd3:  > C',
      'd2: c b > W',
      'd1: a > start',
    ]);
    expect(trip.days.map(({ id }) => dayKind(trip, id))).toEqual([
      ...['ride', 'ride', 'loop', 'rest', 'ride', 'ride'],
    ]);
    expect(trip.stays).toEqual(TRIP_BODY.stays);
  });

  it.each([
    ['the example', TRIP_BODY],
    ['four weeks', fullTripBody()],
    ['one that ends at a place', endingAt({ kind: 'place', ...CAMP })],
    ['one that ends at a hotel', endingAt(nightAt(T))],
    ['one with a night at home', withDays({ [d3]: { end: { kind: 'start' } } })],
    [
      'one with a night at home that ends elsewhere',
      withDays({ [d3]: { end: { kind: 'start' } } }, endingAt({ kind: 'place', ...CAMP })),
    ],
    ['one with an open night', withDays({ [d2]: { end: { kind: 'open' } } })],
    ['one with skipped days', withDays({ [d1]: { skipped: true }, [d4]: { skipped: true } })],
  ])('twice is as it was: %s', (_name, trip) => {
    expect(turned(turned(trip))).toEqual(trip);
  });

  it('still comes home on the way', () => {
    const trip = turned(withDays({ [d3]: { end: { kind: 'start' } } }));

    expect(trip.days.map(({ end }) => end.kind)).toEqual([
      ...['stay', 'stay', 'start', 'stay', 'stay', 'start'],
    ]);
  });

  it('starts where it ended', () => {
    const atCamp = turned(endingAt({ kind: 'place', ...CAMP }));
    const { name, lat, lon } = TRIP_BODY.stays[2];

    expect(atCamp.start).toEqual(CAMP);
    expect(atCamp.days.at(-1).end).toEqual({ kind: 'place', ...TRIP_BODY.start });
    expect(turned(endingAt(nightAt(T))).start).toEqual({ name, lat, lon });
  });

  it('keeps the booking of the hotel it starts from', () => {
    const trip = endingAt(nightAt(W));
    const once = withDays({ [d1]: { end: { kind: 'place', ...CAMP } } }, trip);

    expect(turned(once).stays).toEqual(TRIP_BODY.stays);
  });

  it.each([
    ['cancelled', 'booked', 1],
    ['idea', 'booked', 1],
    ['toCancel', 'idea', 1],
    ['cancelled', 'toCancel', 1],
    ['booked', 'cancelled', 0],
    ['cancelled', 'cancelled', 0],
  ])('ends at the likelier of one hotel entered twice: %s, %s', (first, second, index) => {
    const newId = idMaker();
    const twins = [first, second].map((status) => ({
      ...{ ...TRIP_BODY.stays[0], ...CAMP, id: newId(), status },
    }));
    const { days } = turned({
      ...endingAt({ kind: 'place', ...HARBOUR }),
      start: CAMP,
      stays: [...TRIP_BODY.stays, ...twins],
    });

    expect(days.at(-1).end).toEqual(nightAt(twins[index].id));
  });

  it('passes home on the way as a place of its own', () => {
    const trip = withDays(
      { [d3]: { end: { kind: 'start' } } },
      endingAt({ kind: 'place', ...CAMP }),
    );

    expect(turned(trip).days[2].end).toEqual({ kind: 'place', ...TRIP_BODY.start });
  });

  it('knows a night at the start from one at the hotel there', () => {
    const { name, lat, lon } = TRIP_BODY.stays[2];
    const trip = withDays(
      { [d3]: { end: { kind: 'start' } } },
      { ...endingAt(nightAt(W)), start: { name, lat, lon } },
    );

    expect(turned(trip).days.at(-1).end).toEqual(nightAt(T));
    expect(turned(turned(trip))).toEqual(trip);
  });

  it('is told from a place that only shares the name or a coordinate of its start', () => {
    const near = [
      { ...CAMP, name: 'Other' },
      { ...CAMP, lat: 1 },
      { ...CAMP, lon: 1 },
    ];
    for (const place of near) {
      const end = { kind: 'place', ...place };
      const trip = withDays({ [d3]: { end } }, endingAt({ kind: 'place', ...CAMP }));

      expect(turned(trip).days[2].end).toEqual(end);
    }
  });

  it('goes by where the days end, also past those that are skipped', () => {
    const trip = withDays({ [d5]: { skipped: true } });
    const once = turned(trip);

    expect(outline(once).slice(0, 3)).toEqual(['d6: f > C', 'd5:  > T', 'd4: e > C']);
    expect(dayEnds(once)[0]).toMatchObject({ dayId: d6, from: TRIP_BODY.start });
  });

  it('has the motorway at the other end, and its plan B the other way too', () => {
    const stops = TRIP_BODY.days[1].stops.map((stop) => ({
      ...stop,
      id: stop.id.replace(/^0{7}3/, '00000008'),
    }));
    const trip = withDays({
      [d1]: { motorwayAt: 'start', motorwayKm: 9 },
      [d2]: { motorwayAt: 'both', planB: { stops, motorwayAt: 'end' } },
      [d5]: { planB: { stops: [] } },
    });
    const once = turned(trip);
    const [second, first] = once.days.slice(4);

    expect(first).toMatchObject({ motorwayAt: 'end', motorwayKm: 9 });
    expect(second).toMatchObject({ motorwayAt: 'both', planB: { motorwayAt: 'start' } });
    expect(second.planB.stops).toEqual(stops.toReversed());
    expect(once.days[1].planB).toEqual({ stops: [] });
    expect(turned(once)).toEqual(trip);
  });
});

describe('a night ferry of a trip turned round', () => {
  const ferry = (trip, stayId) => ({
    ...trip,
    stays: trip.stays.map((stay) =>
      stay.id === stayId ? { ...stay, address: 'Quay', wakeUpAt: HARBOUR } : stay,
    ),
  });

  it('leaves where it arrived', () => {
    const trip = ferry(TRIP_BODY, W);
    const once = turned(trip);
    const { lat, lon } = TRIP_BODY.stays[0];

    expect(once.stays[0]).toMatchObject({
      ...{ address: 'Harbour', lat: HARBOUR.lat, lon: HARBOUR.lon },
      wakeUpAt: { name: 'Quay', lat, lon },
    });
    expect(dayEnds(once).slice(-2)).toMatchObject([
      { dayId: d2, to: { lat: HARBOUR.lat, lon: HARBOUR.lon } },
      { dayId: d1, from: { name: 'Quay', lat, lon } },
    ]);
    expect(turned(once)).toEqual(trip);
  });

  it('may be where the trip ends, which then starts at the quay', () => {
    const trip = ferry(endingAt(nightAt(T)), T);
    const { lat, lon } = TRIP_BODY.stays[2];

    expect(turned(trip).start).toEqual({ name: 'Quay', lat, lon });
    expect(turned(turned(trip))).toEqual(trip);
  });
});

describe('a trip that cannot be turned round', () => {
  it('ends nowhere yet, keeps an exact line, or is the same either way', () => {
    const loop = { ...TRIP_BODY, days: [{ ...TRIP_BODY.days[0], end: { kind: 'start' } }] };

    expect(reverseTrip(endingAt({ kind: 'open' }))).toEqual({ refused: 'openEnd' });
    expect(reverseTrip(withDays({ [d3]: { lineId: TRIP_LINE_ID } }))).toEqual({
      refused: 'exactLine',
    });
    expect(reverseTrip(loop)).toEqual({ refused: 'nothingToDo' });
  });

  it('is another one by now', () => {
    const operation = reverseTrip(TRIP_BODY);
    const [first, second] = TRIP_BODY.days;
    const without = (days) => ({ ...TRIP_BODY, days });
    const stops = [...first.stops, ...second.stops].map(({ id }) => id);

    expect(stops).toEqual([a, b, c]);
    expectSkipped(without(TRIP_BODY.days.slice(1)), operation);
    expectSkipped(without(TRIP_BODY.days.with(0, { ...first, stops: [] })), operation);
    expectSkipped(
      { ...TRIP_BODY, stays: [...TRIP_BODY.stays, { ...TRIP_BODY.stays[0], id: 'x' }] },
      operation,
    );
    expect(operation.days.map(({ dayId }) => dayId)).toEqual([d6, d5, d4, d3, d2, d1]);
  });

  it('is still the same with its stops and hotels in another order', () => {
    const operation = reverseTrip(TRIP_BODY);
    const [first, second, ...others] = TRIP_BODY.days;
    const stops = second.stops.toReversed();
    const trip = {
      ...TRIP_BODY,
      days: [{ ...second, stops }, first, ...others],
      stays: TRIP_BODY.stays.toReversed(),
    };

    expect(outline(applied(trip, operation))).toEqual(outline(turned(TRIP_BODY)));
  });
});
