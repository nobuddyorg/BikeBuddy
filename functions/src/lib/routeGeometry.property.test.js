'use strict';

const fc = require('fast-check');
const { decodePolyline, placesAlong, placesApart, sharedPart } = require('./routeGeometry');
const { encodePolyline } = require('../../test/fixtures/valhallaAnswers');

const microdegrees = (limit) =>
  fc.integer({ min: -limit * 1e6, max: limit * 1e6 }).map((value) => value / 1e6);
const line = fc.array(fc.tuple(microdegrees(90), microdegrees(180)), { maxLength: 100 });

describe('decodePolyline (properties)', () => {
  it('reads back every point of any encoded line, anywhere on earth', () => {
    fc.assert(
      fc.property(line, (points) => {
        const decoded = decodePolyline(encodePolyline(points));
        // Adding zero turns -0, which the format cannot carry, into 0.
        expect(decoded).toEqual(points.map((point) => point.map((value) => value + 0)));
      }),
    );
  });
});

describe('placesApart (properties)', () => {
  const road = fc.array(
    fc
      .tuple(fc.integer({ min: 0, max: 40 }), fc.integer({ min: 0, max: 40 }))
      .map(([north, east]) => [47 + north / 1000, 8 + east / 1000]),
    { minLength: 2, maxLength: 8 },
  );

  it('are the rest of what two roads share, and none beside itself', () => {
    fc.assert(
      fc.property(road, road, (points, other) => {
        const apart = placesApart(points, placesAlong(other));
        const all = placesApart(points, placesAlong([]));
        fc.pre(all.length > 0);
        expect(sharedPart(points, placesAlong(other))).toBeCloseTo(
          1 - apart.length / all.length,
          9,
        );
        expect(placesApart(points, placesAlong(points))).toEqual([]);
      }),
    );
  });
});
