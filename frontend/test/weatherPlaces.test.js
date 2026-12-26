import { describe, expect, it } from 'vitest';
import { distanceKm } from '../src/lib/earthDistance.js';
import { highestKm, weatherPlaces } from '../src/lib/weatherPlaces.js';
import { DAY_IDS, STAY_IDS, TRIP_BODY } from './trips.js';
import { knownTrip, straightRoute } from './weather.setup.js';

const { d1, d2, d3, d4, d5, d6 } = DAY_IDS;
const position = ({ lat, lon }) => ({ lat, lon });
const stay = (id) => position(TRIP_BODY.stays.find((one) => one.id === id));
const [W, C, T] = [STAY_IDS.W, STAY_IDS.C, STAY_IDS.T].map(stay);
const START = position(TRIP_BODY.start);
const stopsOf = (index) => TRIP_BODY.days[index].stops.map(position);
const only = (...dayIds) => ({
  ...TRIP_BODY,
  days: TRIP_BODY.days.map((day) =>
    dayIds.includes(day.id) ? day : { ...day, end: { kind: 'open' }, stops: [] },
  ),
});

describe('the places to ask for', () => {
  it('are the ends and stops of each day, and more along the way', () => {
    const places = weatherPlaces(knownTrip(TRIP_BODY));

    expect(places).toEqual(
      expect.arrayContaining([START, W, C, T, ...stopsOf(0), ...stopsOf(1), ...stopsOf(3)]),
    );
    expect(places.length).toBeGreaterThan(9);
    expect(places.length).toBeLessThan(45);
  });

  it('name nobody and nothing', () => {
    for (const place of weatherPlaces(knownTrip(TRIP_BODY))) {
      expect(Object.keys(place)).toEqual(['lat', 'lon']);
    }
  });

  it('are the ends and stops as long as no route is known', () => {
    const known = { ...knownTrip(TRIP_BODY), routes: new Map([[d1, { routeId: '' }]]) };

    expect(weatherPlaces(known)).toEqual([
      ...[START, W, ...stopsOf(0), C, ...stopsOf(1), ...stopsOf(3), T, ...stopsOf(5)],
    ]);
  });

  it('are none twice', () => {
    const routes = new Map();
    const twice = weatherPlaces({ ...knownTrip(only(d2, d3, d4)), routes });

    expect(twice.filter(({ lat }) => lat === C.lat)).toHaveLength(1);
  });

  it('are those of the highest points too', () => {
    const profile = [
      [0, 100],
      [31, 900],
      [40, 900],
      [50, 200],
    ];
    const route = straightRoute([W, C]);
    const known = knownTrip(TRIP_BODY);
    const with2 = (changes) => ({
      ...known,
      routes: new Map([[d2, { routeId: 'r', route: { ...route, ...changes } }]]),
    });
    const places = weatherPlaces(with2({ profile }));
    const expected = weatherPlaces(with2({ profile: [] }));

    expect(highestKm({ profile })).toBe(31);
    expect(highestKm({ profile: [] })).toBeUndefined();
    expect(distanceKm(places[0], W)).toBeCloseTo(31 / 1.33, 1);
    expect(expected[0]).toEqual(START);
  });

  it('leave out a place that is only passed', () => {
    const [first, ...others] = TRIP_BODY.days;
    const stops = [{ ...first.stops[0], through: true }];
    const known = knownTrip({ ...TRIP_BODY, days: [{ ...first, stops }, ...others] });

    expect(weatherPlaces({ ...known, routes: new Map() })).not.toContainEqual(stopsOf(0)[0]);
  });

  it('are those of the days with a forecast only', () => {
    const on = (today, trip = TRIP_BODY) =>
      weatherPlaces({ ...knownTrip(trip, { today }), routes: new Map() });

    expect(on('2027-05-18')).toEqual([]);
    expect(on('2027-05-19')).toEqual([START, W, ...stopsOf(0)]);
    expect(on('2027-06-08')).toEqual([T, START, ...stopsOf(5)]);
    expect(on('2027-06-09')).toEqual([]);
    expect(on('2027-06-01', { ...TRIP_BODY, startDate: undefined })).toEqual([]);
  });

  it('leave out a day that leads nowhere yet, and the unknown end of one with a line', () => {
    const open = { ...only(), days: only().days.slice(0, 1) };
    expect(weatherPlaces(knownTrip(open))).toEqual([]);

    const days = [{ ...open.days[0], lineId: 'line' }];
    const known = { ...knownTrip({ ...open, days }), routes: new Map() };
    expect(weatherPlaces(known)).toEqual([START]);
  });

  it('leave out the unknown start of a day with a line', () => {
    const days = [{ ...only().days[0] }, { ...TRIP_BODY.days[1], stops: [], lineId: 'line' }];
    const known = { ...knownTrip({ ...TRIP_BODY, days }), routes: new Map() };
    expect(weatherPlaces(known)).toEqual([C]);
  });

  it('reach the end of a line that leads nowhere yet', () => {
    // 142 km of road over 107 as the crow flies, looked at every 9.5 km of road.
    const line = [
      { lat: 48, lon: 7 },
      { lat: 48 + 107 / 111.195, lon: 7 },
    ];
    const days = [{ ...only().days[0], lineId: 'line' }];
    const known = knownTrip({ ...TRIP_BODY, start: line[0], days });
    const routes = new Map([[d1, { routeId: 'r', route: straightRoute(line) }]]);
    const kilometres = weatherPlaces({ ...known, routes }).map((place) =>
      Math.round(distanceKm(line[0], place)),
    );

    expect(kilometres).toEqual([0, 21, 43, 64, 86, 107]);
    expect(weatherPlaces({ ...known, routes, dates: new Map() })).toEqual([]);
  });

  it('do not change when the points of a route are loaded', () => {
    const known = knownTrip(TRIP_BODY);
    const loaded = new Map(
      [...known.routes].map(([dayId, { routeId, route }]) => [
        dayId,
        { routeId, route: { ...route, points: [[1, 1]] } },
      ]),
    );
    expect(weatherPlaces({ ...known, routes: loaded })).toEqual(weatherPlaces(known));
  });

  it('are never so near that they have the same weather', () => {
    const places = weatherPlaces(knownTrip(TRIP_BODY));
    for (const [index, place] of places.entries()) {
      for (const other of places.slice(0, index)) {
        expect(distanceKm(place, other)).toBeGreaterThan(2);
      }
    }
  });
});

describe('the days of the example', () => {
  it('are all within the forecast', () => {
    expect([...knownTrip(TRIP_BODY).routes.keys()]).toEqual([d1, d2, d4, d5, d6]);
  });
});
