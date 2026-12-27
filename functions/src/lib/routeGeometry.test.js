'use strict';

const {
  decodePolyline,
  hopBetween,
  curviness,
  placesAlong,
  sharedPart,
  placesApart,
} = require('./routeGeometry');

const METERS_PER_DEGREE = 111320;
const degrees = (meters) => meters / METERS_PER_DEGREE;

/** A line from the equator that walks each hop: [meters, heading in degrees]. */
function walk(hops) {
  const points = [[0, 0]];
  for (const [meters, heading] of hops) {
    const [latitude, longitude] = points.at(-1);
    const radians = (heading * Math.PI) / 180;
    points.push([
      latitude + degrees(meters * Math.cos(radians)),
      longitude + degrees(meters * Math.sin(radians)),
    ]);
  }
  return points;
}

describe('decodePolyline', () => {
  it("reads the format's reference line at six decimals", () => {
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
      [3.85, -12.02],
      [4.07, -12.095],
      [4.3252, -12.6453],
    ]);
  });

  it('reads an empty line as no points', () => {
    expect(decodePolyline('')).toEqual([]);
  });
});

describe('hopBetween', () => {
  it.each([
    ['north', [1, 0], 0],
    ['east', [0, 1], 90],
    ['south', [-1, 0], 180],
    ['west', [0, -1], 270],
  ])('measures a degree due %s of the equator and its heading', (_name, to, heading) => {
    expect(hopBetween([0, 0], to)).toEqual({ meters: METERS_PER_DEGREE, heading });
  });

  it('shortens a degree of longitude away from the equator', () => {
    expect(hopBetween([60, 8], [60, 9]).meters).toBeCloseTo(METERS_PER_DEGREE / 2, 6);
  });

  it('measures from the first point, not from the origin', () => {
    const hop = hopBetween([50, 8], [50.01, 8]);
    expect(hop.meters).toBeCloseTo(1113.2, 6);
    expect(hop.heading).toBe(0);
  });
});

describe('curviness', () => {
  it('is zero for a straight road', () => {
    expect(
      curviness(
        walk([
          [500, 0],
          [500, 0],
        ]),
      ),
    ).toBe(0);
  });

  it.each([
    ['no points', []],
    ['one point', [[50, 8]]],
  ])('is zero for %s', (_label, points) => {
    expect(curviness(points)).toBe(0);
  });

  it('is the degrees of bend per kilometre, to either side', () => {
    const bends = walk([
      [500, 0],
      [500, 30],
      [500, 10],
      [500, 10],
    ]);
    expect(curviness(bends)).toBeCloseTo((30 + 20) / 2, 3);
  });

  it('takes the short way round where the heading passes north', () => {
    const acrossNorth = walk([
      [500, 350],
      [500, 10],
    ]);
    expect(curviness(acrossNorth)).toBeCloseTo(20, 3);
  });

  it('does not count the right angles of city streets as curves', () => {
    const blocks = walk([
      [250, 0],
      [250, 90],
      [250, 0],
      [250, 90],
    ]);
    expect(curviness(blocks)).toBe(0);
  });

  it('counts a bend of exactly 60 degrees, and none sharper', () => {
    // From due east to north-north-east: exact in floating point, unlike a walked bend.
    const sixty = [
      [0, 0],
      [0.001, 0.001 * Math.sqrt(3)],
      [0.002, 0.001 * Math.sqrt(3)],
    ];
    expect(curviness(sixty)).toBeGreaterThan(0);
    expect(
      curviness(
        walk([
          [500, 0],
          [500, 61],
        ]),
      ),
    ).toBe(0);
  });

  it('ignores hops under five metres, whose heading is digitising noise', () => {
    const noisy = walk([
      [500, 0],
      [4.9, 45],
      [500, 0],
    ]);
    expect(curviness(noisy)).toBe(0);
  });

  it('counts a hop of exactly five metres', () => {
    const fiveMetersNorth = [
      [0, 0],
      [degrees(5), 0],
      [degrees(5) + 0.001, 0.0005],
    ];
    expect(curviness(fiveMetersNorth)).toBeGreaterThan(0);
  });
});

describe('sharedPart', () => {
  const METERS_PER_DEGREE_EAST = METERS_PER_DEGREE * Math.cos((50 * Math.PI) / 180);
  const roadNorth = ({ fromMeters = 0 } = {}) => [
    [50 + degrees(fromMeters), 8.68],
    [50 + degrees(10_000), 8.68],
  ];

  it('is 1 for the same road, in either direction', () => {
    expect(sharedPart(roadNorth(), placesAlong(roadNorth()))).toBe(1);
    expect(sharedPart(roadNorth().toReversed(), placesAlong(roadNorth()))).toBe(1);
  });

  it('does not depend on how densely either line is drawn', () => {
    const dense = Array.from({ length: 101 }, (_, index) => [50 + degrees(index * 100), 8.68]);
    expect(sharedPart(roadNorth(), placesAlong(dense))).toBe(1);
    expect(sharedPart(dense, placesAlong(roadNorth()))).toBe(1);
  });

  const moved = (points, { northMeters = 0, eastMeters = 0 }) =>
    points.map(([latitude, longitude]) => [
      latitude + degrees(northMeters),
      longitude + eastMeters / METERS_PER_DEGREE_EAST,
    ]);
  const roadEast = [
    [50, 8.68],
    [50, 8.8],
  ];

  it.each([
    ['east', roadNorth(), { eastMeters: 140 }, { eastMeters: 400 }],
    ['west', roadNorth(), { eastMeters: -140 }, { eastMeters: -400 }],
    ['north', roadEast, { northMeters: 140 }, { northMeters: 400 }],
    ['south', roadEast, { northMeters: -140 }, { northMeters: -400 }],
  ])(
    'takes carriageways 140 m apart for one road, not one 400 m off: %s',
    (_side, road, near, far) => {
      expect(sharedPart(moved(road, near), placesAlong(road))).toBeGreaterThan(0.95);
      expect(sharedPart(moved(road, far), placesAlong(road))).toBe(0);
    },
  );

  it('is the part of the first line that runs along the other', () => {
    const lastQuarter = roadNorth({ fromMeters: 7_500 });
    expect(sharedPart(roadNorth(), placesAlong(lastQuarter))).toBeCloseTo(0.25, 1);
    expect(sharedPart(lastQuarter, placesAlong(roadNorth()))).toBe(1);
  });

  it('counts a mere crossing as next to nothing', () => {
    const crossing = [
      [50 + degrees(5_000), 8.6],
      [50 + degrees(5_000), 8.76],
    ];
    expect(sharedPart(roadNorth(), placesAlong(crossing))).toBeGreaterThan(0);
    expect(sharedPart(roadNorth(), placesAlong(crossing))).toBeLessThan(0.05);
  });

  it('is 0 for a line without length, and next to one', () => {
    const [start] = roadNorth();
    expect(sharedPart([start], placesAlong(roadNorth()))).toBe(0);
    expect(sharedPart([start, start], placesAlong(roadNorth()))).toBe(0);
    expect(sharedPart(roadNorth(), placesAlong([]))).toBe(0);
  });
});

describe('placesApart', () => {
  const WAY = [
    [47, 8],
    [47.03, 8],
  ];

  it('are where the other line goes elsewhere, in riding order and evenly dense', () => {
    const [first, ...others] = placesApart(
      WAY,
      placesAlong([
        [47, 8],
        [47.01, 8],
      ]),
    );

    // Within a cell beside the end of the other line it still counts as the same road.
    expect(first[0]).toBeGreaterThan(47.01);
    expect(first[0]).toBeLessThan(47.014);
    expect(others.at(-1)[0]).toBeGreaterThan(47.029);
    const steps = others.map(([latitude], index) => latitude - [first, ...others][index][0]);
    expect(Math.max(...steps)).toBeLessThan(0.0005);
    expect(Math.min(...steps)).toBeGreaterThan(0);
  });

  it('are none along the same road, and all of it beside no other', () => {
    expect(placesApart(WAY, placesAlong(WAY.toReversed()))).toEqual([]);
    expect(placesApart(WAY, placesAlong([]))[0]).toEqual([47, 8]);
  });
});
