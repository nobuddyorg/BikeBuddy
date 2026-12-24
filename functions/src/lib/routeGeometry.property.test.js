'use strict';

const fc = require('fast-check');
const { decodePolyline } = require('./routeGeometry');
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
