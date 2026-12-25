'use strict';

// The trips both sides are tested with: a slip in them would be taken for the rule.

const { isUuid, MAX_ROUTE_STOPS } = require('../../src/lib/validation');
const { MAX_JSON_BYTES } = require('../../src/lib/jsonBody');
const { MAX_ROUTE_POINTS } = require('../../src/lib/plannedRouteResponse');
const {
  TRIP_ID,
  TRIP_SAVE_ID,
  TRIP_LINE_ID,
  DAY_IDS,
  STOP_IDS,
  STAY_IDS,
  TRIP_BODY,
  TRIP_DAYS,
  DAY_ROUTE,
  fullTripBody,
  tripDocument,
  largestDayRoute,
} = require('../fixtures/trips');

const idsOf = (items) => items.map(({ id }) => id);
const stopsOf = ({ days }) => days.flatMap(({ stops }) => stops);

describe.each([
  ['the example', TRIP_BODY],
  ['28 days', fullTripBody()],
])('the trip of %s', (_name, trip) => {
  test('names each of its parts by an id of its own', () => {
    const ids = idsOf([...trip.days, ...stopsOf(trip), ...trip.stays, ...trip.ideas]);

    expect(ids.filter((id) => !isUuid(id))).toEqual([]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('sleeps, and compares, only at stays it holds', () => {
    const nights = trip.days.flatMap(({ end }) => (end.kind === 'stay' ? [end.stayId] : []));
    const targets = trip.stays.flatMap(({ alternativeTo }) => alternativeTo ?? []);

    expect(nights).toHaveLength(trip.days.length - 1);
    expect([...nights, ...targets].filter((id) => !idsOf(trip.stays).includes(id))).toEqual([]);
  });
});

describe('the example', () => {
  test('is the one of the plan: a, then b and c, a rest, e, none, f', () => {
    const { a, b, c, e, f } = STOP_IDS;
    const { W, C, T } = STAY_IDS;

    expect(TRIP_BODY.days.map(({ stops }) => idsOf(stops))).toEqual([
      [a],
      [b, c],
      [],
      [e],
      [],
      [f],
    ]);
    expect(TRIP_BODY.days.map(({ end }) => end.stayId ?? end.kind)).toEqual([
      ...[W, C, C, C, T],
      'start',
    ]);
    expect(TRIP_DAYS.map(({ dayId }) => dayId)).toEqual(Object.values(DAY_IDS));
  });

  test('rides from where the day before ended, over its stops', () => {
    const positionOf = ({ lat, lon }) => ({ lat, lon });
    TRIP_DAYS.forEach(({ from, to, wish }, index) => {
      expect(from).toEqual(index === 0 ? TRIP_BODY.start : TRIP_DAYS[index - 1].to);
      if (!wish) return;
      const places = [from, ...TRIP_BODY.days[index].stops, to];
      expect(wish.places).toEqual(places.map(positionOf));
    });
  });

  test('is stored under its own ids', () => {
    const document = tripDocument({ recentSaveIds: [TRIP_SAVE_ID] });

    expect([TRIP_ID, TRIP_SAVE_ID, TRIP_LINE_ID].every(isUuid)).toBe(true);
    expect(document).toMatchObject({ ...TRIP_BODY, id: TRIP_ID, recentSaveIds: [TRIP_SAVE_ID] });
  });
});

test('28 days with 8 stops, 60 stays and 60 ideas fit into one save', () => {
  const trip = fullTripBody();

  expect(trip.days.map(({ stops }) => stops.length)).toEqual(Array(28).fill(MAX_ROUTE_STOPS - 2));
  expect([trip.stays.length, trip.ideas.length]).toEqual([60, 60]);
  expect(Buffer.byteLength(JSON.stringify(trip))).toBeLessThan(MAX_JSON_BYTES / 2);
});

describe.each([
  ['the day route', DAY_ROUTE, TRIP_DAYS[0].wish.places.length],
  ['the largest day route', largestDayRoute(), MAX_ROUTE_STOPS],
])('%s', (_name, route, places) => {
  test('counts from the first place to the last, and adds up', () => {
    const { checkpoints, points, distanceKm, durationSeconds } = route;

    expect(checkpoints).toHaveLength(places);
    expect(checkpoints[0]).toEqual({ pointIndex: 0, km: 0, seconds: 0 });
    expect(checkpoints.at(-1)).toEqual({
      pointIndex: points.length - 1,
      km: distanceKm,
      seconds: durationSeconds,
    });
    expect(points.length).toBeLessThanOrEqual(MAX_ROUTE_POINTS);
  });
});
