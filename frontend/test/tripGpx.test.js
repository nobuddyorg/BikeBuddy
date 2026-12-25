import { describe, it, expect } from 'vitest';

import { readGpx } from '../src/lib/gpxText.js';
import { tripToGpx } from '../src/lib/tripGpx.js';
import { dayNames, endPlace } from '../src/lib/tripNames.js';
import { IDS, TRIER, smallTrip } from './smallTrip.js';

const route = {
  points: [
    [49.757, 6.641],
    [48.079, 7.358],
  ],
  profile: [
    [0, 130],
    [200, 190],
  ],
};
const choice = (changes) => ({
  dayIds: [IDS.RIDE_OUT, IDS.RIDE_HOME],
  routes: new Map([
    [IDS.RIDE_OUT, route],
    [IDS.RIDE_HOME, { points: route.points.toReversed(), profile: [] }],
  ]),
  numbers: new Map([
    [IDS.RIDE_OUT, 1],
    [IDS.REST, 2],
    [IDS.RIDE_HOME, 3],
  ]),
  dates: new Map([
    [IDS.RIDE_OUT, '2027-06-04'],
    [IDS.REST, '2027-06-05'],
    [IDS.RIDE_HOME, '2027-06-06'],
  ]),
  dayLabel: (number) => `Day ${number}`,
  ...changes,
});

describe('endPlace and dayNames', () => {
  const trip = smallTrip();

  it('names a night after its house, or else its address', () => {
    expect(endPlace(trip, { kind: 'start' })).toEqual(TRIER);
    expect(endPlace(trip, { kind: 'stay', stayId: IDS.HOTEL })).toEqual({
      name: 'Hotel Sonne',
      lat: 48.079,
      lon: 7.358,
    });
    expect(endPlace(trip, { kind: 'stay', stayId: IDS.OTHER_HOTEL }).lon).toBe(7.3);
    const unnamed = trip.stays.map((stay) => ({ ...stay, name: '', address: 'Beispielweg 1' }));
    expect(endPlace({ ...trip, stays: unnamed }, { kind: 'stay', stayId: IDS.HOTEL }).name).toBe(
      'Beispielweg 1',
    );
    expect(endPlace(trip, { kind: 'place', name: 'Nice', lat: 43, lon: 7 })).toEqual({
      name: 'Nice',
      lat: 43,
      lon: 7,
    });
    expect(endPlace(trip, { kind: 'place', lat: 43, lon: 7 }).name).toBe('');
    expect(endPlace(trip, { kind: 'open' })).toBeUndefined();
  });

  it('calls a day by its title, or by where it leads', () => {
    expect([...dayNames(trip)]).toEqual([
      [IDS.RIDE_OUT, 'Trier – Hotel Sonne'],
      [IDS.REST, 'Rest'],
      [IDS.RIDE_HOME, 'Hotel Sonne – Trier'],
    ]);
  });

  it('names a place once, and none without a name', () => {
    const { REST } = IDS;
    const days = trip.days.map((day) => ({ ...day, title: '', skipped: undefined }));
    const names = dayNames({ ...trip, days });
    expect(names.get(REST)).toBe('Hotel Sonne');
    // Behind an open night only the end of the day is known.
    expect(names.get(IDS.SKIPPED)).toBe('Hotel Sonne');
    expect(names.get(IDS.RIDE_HOME)).toBe('Trier');
    const nameless = { ...trip, days: days.slice(3), start: { ...TRIER, name: '' } };
    expect([...dayNames(nameless).values()]).toEqual(['']);
  });
});

describe('tripToGpx', () => {
  it('writes a file that is read back as it was', () => {
    const { gpx, missingDayIds } = tripToGpx(smallTrip({ name: 'Hills & <passes>' }), choice());
    expect(missingDayIds).toEqual([]);
    expect(gpx.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1"')).toBe(true);
    expect(gpx).toContain('xmlns="http://www.topografix.com/GPX/1/1"');
    expect(readGpx(gpx)).toEqual({
      name: 'Hills & <passes>',
      tracks: [
        {
          name: 'Day 1: Trier – Hotel Sonne',
          points: route.points,
          heights: [130, 190],
          times: [],
        },
        {
          name: 'Day 3: Hotel Sonne – Trier',
          points: route.points.toReversed(),
          heights: [],
          times: [],
        },
      ],
      waypoints: [
        { name: 'Metz', lat: 49.12, lon: 6.177 },
        { name: 'Hotel Sonne', lat: 48.079, lon: 7.358 },
      ],
      skippedPoints: 0,
      routesLeftOut: 0,
    });
    expect(gpx).not.toContain('<time>');
  });

  it('writes each element on a line of its own, and nothing for what is not known', () => {
    const [first] = smallTrip().days;
    const trip = smallTrip({ days: [{ ...first, title: 'A', stops: [], end: { kind: 'open' } }] });
    const routes = new Map([[IDS.RIDE_OUT, { ...route, profile: [] }]]);
    const { gpx } = tripToGpx(trip, choice({ dayIds: [IDS.RIDE_OUT], routes, dates: new Map() }));
    expect(gpx.split('\n').slice(2)).toEqual([
      '<metadata><name>Day 1: A</name></metadata>',
      '<trk><name>Day 1: A</name><trkseg>',
      '<trkpt lat="49.757" lon="6.641"/>',
      '<trkpt lat="48.079" lon="7.358"/>',
      '</trkseg></trk>',
      '</gpx>',
    ]);
  });

  it('gives one day alone its name and its date', () => {
    const { gpx } = tripToGpx(smallTrip(), choice({ dayIds: [IDS.RIDE_HOME] }));
    expect(gpx).toContain(
      '<metadata><name>Day 3: Hotel Sonne – Trier</name><time>2027-06-06T12:00:00Z</time></metadata>\n<trk>',
    );
    const undated = tripToGpx(smallTrip(), choice({ dayIds: [IDS.RIDE_HOME], dates: new Map() }));
    expect(undated.gpx).not.toContain('<time>');
  });

  it('marks where one sleeps once, and nothing without a place', () => {
    const [first] = smallTrip().days;
    const days = [
      { ...first, stops: [] },
      { ...first, id: IDS.REST, stops: [] },
      { ...first, id: IDS.SKIPPED, stops: [], end: { kind: 'open' } },
    ];
    const dayIds = days.map(({ id }) => id);
    const routes = new Map(dayIds.map((id) => [id, route]));
    const { gpx } = tripToGpx(smallTrip({ days }), choice({ dayIds, routes }));
    expect(readGpx(gpx).waypoints).toHaveLength(1);
  });

  it('writes neither an empty name nor a colon without one', () => {
    const [first] = smallTrip().days;
    const days = [
      { ...first, end: { kind: 'open' }, stops: [first.stops[0], { ...first.stops[0], name: '' }] },
    ];
    const trip = smallTrip({ days, start: { ...TRIER, name: '' } });
    const { gpx } = tripToGpx(trip, choice({ dayIds: [IDS.RIDE_OUT] }));
    expect(gpx).toContain('<trk><name>Day 1</name>');
    expect(gpx).toContain('<wpt lat="49.12" lon="6.177"></wpt>');
    expect(gpx).not.toContain('<name></name>');
  });

  it('names the days whose route is not loaded', () => {
    const routes = new Map([[IDS.RIDE_HOME, route]]);
    const { gpx, missingDayIds } = tripToGpx(smallTrip(), choice({ routes }));
    expect(missingDayIds).toEqual([IDS.RIDE_OUT]);
    expect(readGpx(gpx).tracks).toHaveLength(1);
    expect(tripToGpx(smallTrip(), choice({ routes: new Map() }))).toEqual({
      gpx: '',
      missingDayIds: [IDS.RIDE_OUT, IDS.RIDE_HOME],
    });
  });

  it('takes only the days asked for, although others have a route', () => {
    const { gpx } = tripToGpx(smallTrip(), choice({ dayIds: [IDS.RIDE_OUT] }));
    expect(readGpx(gpx).tracks).toHaveLength(1);
  });
});
