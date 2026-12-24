import { describe, it, expect } from 'vitest';
import {
  MAX_STOPS,
  addStop,
  removeStop,
  replaceStop,
  moveStopUp,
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

describe('addStop', () => {
  it('appends the stop as the new destination', () => {
    expect(addStop([], FRANKFURT)).toEqual([FRANKFURT]);
    expect(addStop([FRANKFURT], FELDBERG)).toEqual([FRANKFURT, FELDBERG]);
  });

  it('takes the last stop the limit allows', () => {
    const oneShort = Array(MAX_STOPS - 1).fill(FRANKFURT);
    expect(addStop(oneShort, FELDBERG)).toEqual([...oneShort, FELDBERG]);
  });

  // The planner tells "nothing changed" by the array's identity.
  it('returns a full list itself', () => {
    const full = Array(MAX_STOPS).fill(FRANKFURT);
    expect(addStop(full, FELDBERG)).toBe(full);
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

describe('moveStopUp', () => {
  it('swaps the stop with the one before it', () => {
    const stops = [FRANKFURT, FELDBERG, LIMBURG];
    expect(moveStopUp(stops, 2)).toEqual([FRANKFURT, LIMBURG, FELDBERG]);
    expect(moveStopUp(stops, 1)).toEqual([FELDBERG, FRANKFURT, LIMBURG]);
  });

  it('returns the list itself for the start, which has nothing before it', () => {
    const stops = [FRANKFURT, FELDBERG];
    expect(moveStopUp(stops, 0)).toBe(stops);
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
    expect(routeToGpx({ name: 'Planned route', points })).toBe(
      `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="BikeBuddy" xmlns="http://www.topografix.com/GPX/1/1">
<trk><name>Planned route</name><trkseg>
<trkpt lat="50.1109" lon="8.6821"/>
<trkpt lat="50.2333" lon="8.4572"/>
</trkseg></trk>
</gpx>`,
    );
  });

  it('escapes every character of the name that XML reserves', () => {
    expect(routeToGpx({ name: '<Taunus> & <Lahn>', points })).toContain(
      '<name>&lt;Taunus&gt; &amp; &lt;Lahn&gt;</name>',
    );
  });

  it.each([
    ['a vertical tab', 'Tour\u{B}Rhein', 'TourRhein'],
    ['a null character', '\u{0}Rhein', 'Rhein'],
    ['half a surrogate pair', 'Rhein\u{D83C}', 'Rhein'],
    ['a noncharacter', 'Rhein\u{FFFE}\u{FFFF}', 'Rhein'],
  ])('leaves out %s, which XML cannot hold', (_, name, written) => {
    expect(routeToGpx({ name, points })).toContain(`<name>${written}</name>`);
  });

  it.each([
    'Tour\tRhein',
    'Tour\nRhein',
    'Tour\rRhein',
    'Rüdesheim 🏍',
    '\u{D7FF}\u{E000}\u{FFFD}\u{10FFFF}',
  ])('keeps %j as it is', (name) => {
    expect(routeToGpx({ name, points })).toContain(`<name>${name}</name>`);
  });
});
