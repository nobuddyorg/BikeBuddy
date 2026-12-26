// @ts-check

/** @typedef {{ lat: number, lon: number }} Position */

const EARTH_RADIUS_KM = 6371;
const toRadians = (/** @type {number} */ degrees) => (degrees * Math.PI) / 180;

/** As the crow flies. @param {Position} from @param {Position} to */
export function distanceKm(from, to) {
  const squaredSine = (/** @type {number} */ degrees) => Math.sin(toRadians(degrees) / 2) ** 2;
  const halfChordSquared =
    squaredSine(to.lat - from.lat) +
    Math.cos(toRadians(from.lat)) * Math.cos(toRadians(to.lat)) * squaredSine(to.lon - from.lon);
  // Rounding can carry two opposite ends of the earth just past 1.
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(1, halfChordSquared)));
}

/** From the first point to each. @param {[number, number][]} points @returns {number[]} */
export function kilometresAlong(points) {
  let km = 0;
  return points.map(([lat, lon], index) => {
    const [fromLat, fromLon] = points[Math.max(0, index - 1)];
    km += distanceKm({ lat: fromLat, lon: fromLon }, { lat, lon });
    return km;
  });
}
