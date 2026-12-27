import { describe, it, expect } from 'vitest';
import {
  MAX_STOPS,
  insertStop,
  reverseStops,
  canReverse,
  removeStop,
  replaceStop,
  moveStop,
  canPreferCurves,
  stopLabel,
  formatCoordinates,
  stopPlace,
  unnamedStops,
  nameStop,
  positionKey,
  routeToGpx,
} from '../src/lib/planner.js';

const FRANKFURT = { lat: 50.1109, lon: 8.6821 };
const FELDBERG = { lat: 50.2333, lon: 8.4572 };
const LIMBURG = { lat: 50.3836, lon: 8.0503 };
const WETZLAR = { lat: 50.5559, lon: 8.5007 };

describe('insertStop', () => {
  it('puts the stop at the place, the later ones moving on', () => {
    const stops = [FRANKFURT, FELDBERG];
    expect(insertStop(stops, { index: 1, stop: LIMBURG })).toEqual([FRANKFURT, LIMBURG, FELDBERG]);
    expect(insertStop(stops, { index: 2, stop: LIMBURG })).toEqual([FRANKFURT, FELDBERG, LIMBURG]);
    expect(stops).toEqual([FRANKFURT, FELDBERG]);
  });

  it('takes the last stop the limit allows', () => {
    const oneShort = Array(MAX_STOPS - 1).fill(FRANKFURT);
    expect(insertStop(oneShort, { index: 0, stop: FELDBERG })).toEqual([FELDBERG, ...oneShort]);
  });

  // The planner tells "nothing changed" by the array's identity.
  it('returns a full list itself', () => {
    const full = Array(MAX_STOPS).fill(FRANKFURT);
    expect(insertStop(full, { index: 0, stop: FELDBERG })).toBe(full);
  });
});

describe('reverseStops', () => {
  const stops = [FRANKFURT, FELDBERG, LIMBURG];

  it('swaps start and destination', () => {
    expect(reverseStops({ stops, roundTrip: false })).toEqual([LIMBURG, FELDBERG, FRANKFURT]);
  });

  it('keeps the start of a round trip', () => {
    expect(reverseStops({ stops, roundTrip: true })).toEqual([FRANKFURT, LIMBURG, FELDBERG]);
  });
});

describe('canReverse', () => {
  it('needs two places to swap, beside the start of a round trip', () => {
    expect(canReverse({ count: 1, roundTrip: false })).toBe(false);
    expect(canReverse({ count: 2, roundTrip: false })).toBe(true);
    expect(canReverse({ count: 2, roundTrip: true })).toBe(false);
    expect(canReverse({ count: 3, roundTrip: true })).toBe(true);
  });
});

describe('removeStop', () => {
  it('removes only the stop at the position, even among equal ones', () => {
    expect(removeStop([FRANKFURT, FELDBERG, LIMBURG], 1)).toEqual([FRANKFURT, LIMBURG]);
    expect(removeStop([FRANKFURT, FELDBERG, FRANKFURT], 2)).toEqual([FRANKFURT, FELDBERG]);
  });
});

describe('replaceStop', () => {
  it('puts the stop in the place of the one at the position, leaving the given list as it was', () => {
    const stops = [FRANKFURT, FELDBERG, LIMBURG];
    expect(replaceStop(stops, { index: 1, stop: WETZLAR })).toEqual([FRANKFURT, WETZLAR, LIMBURG]);
    expect(stops).toEqual([FRANKFURT, FELDBERG, LIMBURG]);
  });
});

describe('moveStop', () => {
  const STOPS = [FRANKFURT, FELDBERG, LIMBURG, WETZLAR];

  it('puts the stop at its new place, the ones between closing up', () => {
    expect(moveStop(STOPS, { from: 0, to: 2 })).toEqual([FELDBERG, LIMBURG, FRANKFURT, WETZLAR]);
    expect(moveStop(STOPS, { from: 3, to: 1 })).toEqual([FRANKFURT, WETZLAR, FELDBERG, LIMBURG]);
    expect(STOPS).toEqual([FRANKFURT, FELDBERG, LIMBURG, WETZLAR]);
  });

  it('returns the list itself for a stop that stays where it is', () => {
    expect(moveStop(STOPS, { from: 1, to: 1 })).toBe(STOPS);
  });
});

describe('canPreferCurves', () => {
  it('holds up to two stops, not with one in between', () => {
    expect(canPreferCurves(0)).toBe(true);
    expect(canPreferCurves(2)).toBe(true);
    expect(canPreferCurves(3)).toBe(false);
  });
});

describe('stopLabel', () => {
  it('names the first stop the start, even while it is the only one', () => {
    expect(stopLabel({ index: 0, count: 1, roundTrip: false })).toEqual({
      key: 'planner.start',
      params: {},
    });
    expect(stopLabel({ index: 0, count: 3, roundTrip: false })).toEqual({
      key: 'planner.start',
      params: {},
    });
  });

  it('names the last stop the destination', () => {
    expect(stopLabel({ index: 1, count: 2, roundTrip: false })).toEqual({
      key: 'planner.destination',
      params: {},
    });
    expect(stopLabel({ index: 3, count: 4, roundTrip: false })).toEqual({
      key: 'planner.destination',
      params: {},
    });
  });

  it('numbers the stops in between as their pins, from 2', () => {
    expect(stopLabel({ index: 1, count: 4, roundTrip: false })).toEqual({
      key: 'planner.via',
      params: { number: 2 },
    });
    expect(stopLabel({ index: 2, count: 4, roundTrip: false })).toEqual({
      key: 'planner.via',
      params: { number: 3 },
    });
  });
});

describe('stopLabel of a round trip', () => {
  it('starts at the start and has no destination', () => {
    expect(stopLabel({ index: 0, count: 2, roundTrip: true })).toEqual({
      key: 'planner.start',
      params: {},
    });
    expect(stopLabel({ index: 1, count: 2, roundTrip: true })).toEqual({
      key: 'planner.via',
      params: { number: 2 },
    });
  });
});

describe('formatCoordinates', () => {
  it('shows four decimals, rounded and padded', () => {
    expect(formatCoordinates({ lat: 50.11094, lon: 8.5 }, 'en-GB')).toBe('50.1109 / 8.5000');
    expect(formatCoordinates({ lat: -33.86885, lon: -70 }, 'en-GB')).toBe('-33.8689 / -70.0000');
  });

  it("uses the locale's decimal mark", () => {
    expect(formatCoordinates(FRANKFURT, 'de-DE')).toBe('50,1109 / 8,6821');
  });
});

describe('stopPlace', () => {
  it('is the name, or the coordinates while there is none', () => {
    expect(stopPlace({ ...FRANKFURT, name: 'Frankfurt am Main' }, 'de-DE')).toBe(
      'Frankfurt am Main',
    );
    expect(stopPlace(FRANKFURT, 'de-DE')).toBe('50,1109 / 8,6821');
  });
});

describe('the names of stops', () => {
  const NAMED = { ...FRANKFURT, name: 'Frankfurt am Main' };

  it('are missing for the stops without one', () => {
    expect(unnamedStops([NAMED, FELDBERG, LIMBURG])).toEqual([FELDBERG, LIMBURG]);
  });

  it('are asked for once per position, whatever the name', () => {
    expect(positionKey(NAMED)).toBe(positionKey(FRANKFURT));
    expect(positionKey({ lat: 1, lon: 23 })).not.toBe(positionKey({ lat: 12, lon: 3 }));
  });

  it('go to the stop at the position, wherever it was moved in the list', () => {
    expect(nameStop([FELDBERG, FRANKFURT], NAMED)).toEqual([FELDBERG, NAMED]);
  });

  it('go to no stop once it is dragged elsewhere or removed', () => {
    const dragged = { ...FRANKFURT, lon: 8.7 };
    expect(nameStop([dragged, FELDBERG], NAMED)).toEqual([dragged, FELDBERG]);
  });

  it('do not replace the name of a place that was searched for', () => {
    const searched = { ...FRANKFURT, name: 'Römerberg' };
    expect(nameStop([searched], NAMED)).toEqual([searched]);
  });
});

describe('routeToGpx', () => {
  const points = [
    [50.1109, 8.6821],
    [50.2333, 8.4572],
  ];

  it('writes the points as one track, in order', () => {
    expect(routeToGpx({ name: 'Planned route', points, stops: [] })).toBe(
      `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="BikeBuddy" xmlns="http://www.topografix.com/GPX/1/1">
<trk><name>Planned route</name><trkseg>
<trkpt lat="50.1109" lon="8.6821"/>
<trkpt lat="50.2333" lon="8.4572"/>
</trkseg></trk>
</gpx>`,
    );
  });

  it('writes its named stops before the track, but never the start', () => {
    const stops = [
      { ...FRANKFURT, name: 'At home' },
      { ...FELDBERG, name: 'Café <Zum Gipfel> & Turm' },
      LIMBURG,
      { ...WETZLAR, name: 'Wetzlar' },
    ];

    const lines = routeToGpx({ name: 'Taunus', points, stops }).split('\n');

    expect(lines.slice(2, 5)).toEqual([
      '<wpt lat="50.2333" lon="8.4572"><name>Café &lt;Zum Gipfel&gt; &amp; Turm</name></wpt>',
      '<wpt lat="50.5559" lon="8.5007"><name>Wetzlar</name></wpt>',
      '<trk><name>Taunus</name><trkseg>',
    ]);
  });

  it('leaves out the start wherever the route comes by again', () => {
    const home = { ...FRANKFURT, name: 'At home' };
    const stops = [home, { ...FELDBERG, name: 'Feldberg' }, { ...FRANKFURT, name: 'Home again' }];

    const gpx = routeToGpx({ name: 'Taunus', points, stops });

    expect(gpx.match(/<wpt .*/g)).toEqual([
      '<wpt lat="50.2333" lon="8.4572"><name>Feldberg</name></wpt>',
    ]);
  });

  it('escapes every character of the name that XML reserves', () => {
    expect(routeToGpx({ name: '<Taunus> & <Lahn>', points, stops: [] })).toContain(
      '<name>&lt;Taunus&gt; &amp; &lt;Lahn&gt;</name>',
    );
  });

  it.each([
    ['a vertical tab', 'Tour\u{B}Rhein', 'TourRhein'],
    ['a null character', '\u{0}Rhein', 'Rhein'],
    ['half a surrogate pair', 'Rhein\u{D83C}', 'Rhein'],
    ['a noncharacter', 'Rhein\u{FFFE}\u{FFFF}', 'Rhein'],
  ])('leaves out %s, which XML cannot hold', (_, name, written) => {
    expect(routeToGpx({ name, points, stops: [] })).toContain(`<name>${written}</name>`);
  });

  it.each([
    'Tour\tRhein',
    'Tour\nRhein',
    'Tour\rRhein',
    'Rüdesheim 🏍',
    '\u{D7FF}\u{E000}\u{FFFD}\u{10FFFF}',
  ])('keeps %j as it is', (name) => {
    expect(routeToGpx({ name, points, stops: [] })).toContain(`<name>${name}</name>`);
  });
});
