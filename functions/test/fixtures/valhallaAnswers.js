'use strict';

// Valhalla's answers built in memory: the encoded line and the maneuvers that index into it.

const POLYLINE_PRECISION = 1e6;

function encodeNumber(value) {
  let remaining = value < 0 ? ~(value << 1) : value << 1;
  let encoded = '';
  while (remaining >= 0x20) {
    encoded += String.fromCharCode((0x20 | (remaining & 0x1f)) + 63);
    remaining >>= 5;
  }
  return encoded + String.fromCharCode(remaining + 63);
}

/** @param {[number, number][]} points latitude, longitude, to six decimals */
function encodePolyline(points) {
  const scaled = points.map((point) =>
    point.map((degrees) => Math.round(degrees * POLYLINE_PRECISION)),
  );
  return scaled
    .map(([latitude, longitude], index) => {
      const [previousLatitude, previousLongitude] = scaled[index - 1] ?? [0, 0];
      return (
        encodeNumber(latitude - previousLatitude) + encodeNumber(longitude - previousLongitude)
      );
    })
    .join('');
}

/**
 * One leg as Valhalla sends it.
 *
 * @param {{ points: [number, number][], length: number, time: number, highway?: boolean }[]} maneuvers
 *   each starts on the last point of the one before
 */
function valhallaLeg(maneuvers) {
  const line = [];
  const indexed = maneuvers.map(({ points, ...maneuver }) => {
    line.push(...(line.length === 0 ? points : points.slice(1)));
    const end = line.length - 1;
    return {
      ...maneuver,
      begin_shape_index: end - points.length + 1,
      end_shape_index: end,
    };
  });
  return { shape: encodePolyline(line), maneuvers: indexed };
}

module.exports = { encodePolyline, valhallaLeg };
