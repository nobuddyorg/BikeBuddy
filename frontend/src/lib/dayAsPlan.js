// @ts-check

import { inheritedSettings, readDays } from './tripDays.js';
import { endPlace } from './tripNames.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripRoutes.js').Route} Route */

/** The most the planner has (functions/src/lib/validation.js): a transfer day takes any motorway. */
const ANY_MOTORWAY_KM = 100;

/** A plan knows a place without a name by its position alone. @param {{ name?: string, lat: number, lon: number }} place */
const asPlanStop = ({ name, lat, lon }) => ({ lat, lon, ...(name && { name }) });

/**
 * A day as a plan of its own, for the planner. A day back to where it started is a round trip.
 *
 * @param {Trip} trip
 * @param {{ dayId: string, name: string, route: Route }} day with a route that has its points
 */
export function dayAsPlan(trip, { dayId, name, route }) {
  const readings = readDays(trip);
  const index = readings.findIndex(({ day }) => day.id === dayId);
  const { day, from, to, kind } = readings[index];
  const roundTrip = kind === 'loop';
  const start = { ...(index > 0 && endPlace(trip, readings[index - 1].day.end)), ...from };
  const { motorwayKm, curvy } = { ...inheritedSettings(trip, dayId), ...day };
  const { points, distanceKm, durationSeconds, withinMotorwayLimit = true } = route;
  return {
    name,
    stops: [start, ...day.stops, ...(roundTrip ? [] : [{ ...endPlace(trip, day.end), ...to }])].map(
      asPlanStop,
    ),
    motorwayKm: day.transfer ? ANY_MOTORWAY_KM : Number(motorwayKm),
    curvy,
    roundTrip,
    route: {
      points,
      distanceKm,
      durationSeconds,
      motorwayKm: route.motorwayKm,
      withinMotorwayLimit,
    },
  };
}
