// @ts-check

import { shapeIndexes } from './lineShape.js';
import { MAX_STOPS } from './planner.js';
import { avoidedOn, inheritedSettings } from './tripDays.js';
import { endPlace, startPlaces } from './tripNames.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripRoutes.js').Route} Route */

/** The most the planner has (functions/src/lib/validation.js): a transfer day takes any motorway. */
const ANY_MOTORWAY_KM = 100;

/** @param {{ name?: string, lat: number, lon: number }} place */
const stopAt = ({ name, lat, lon }) => ({ lat, lon, ...(name && { name }) });

/** What the API stores of a route that it calculated; a line of the rider's own is none. @param {Route} route */
function calculated({ points, distanceKm, durationSeconds, motorwayKm, ...facts }) {
  const { withinMotorwayLimit, hasToll, hasFerry, tolls, ferries } = facts;
  const route = { points, distanceKm, durationSeconds, motorwayKm, withinMotorwayLimit };
  if (Object.values(route).includes(undefined)) return {};
  return { route: { ...route, hasToll, hasFerry, tolls, ferries } };
}

/**
 * A day with a route as a plan of its own, for POST /plans.
 *
 * @param {Trip} trip
 * @param {{ dayId: string, name: string, route: Route & { points: [number, number][] } }} choice
 */
export function planFromDay(trip, { dayId, name, route }) {
  const day = /** @type {import('./tripDays.js').Day} */ (trip.days.find(({ id }) => id === dayId));
  const { motorwayKm: limitKm = 0, curvy } = { ...inheritedSettings(trip, dayId), ...day };
  const settings = { curvy, ...avoidedOn(trip, dayId) };
  const motorwayKm = day.transfer ? ANY_MOTORWAY_KM : limitKm;
  if (day.lineId) {
    const { points } = route;
    const stops = shapeIndexes(points, MAX_STOPS).map((index) => {
      const [lat, lon] = points[index];
      return { lat, lon };
    });
    return { name, stops, motorwayKm, ...settings, roundTrip: false };
  }
  const places = [startPlaces(trip).get(dayId), ...day.stops, endPlace(trip, day.end)];
  const stops = places.map((place) => stopAt(/** @type {any} */ (place)));
  const [first, last] = [stops[0], stops[stops.length - 1]];
  const roundTrip = first.lat === last.lat && first.lon === last.lon;
  return {
    name,
    stops: roundTrip ? stops.slice(0, -1) : stops,
    motorwayKm,
    ...settings,
    roundTrip,
    ...calculated(route),
  };
}
