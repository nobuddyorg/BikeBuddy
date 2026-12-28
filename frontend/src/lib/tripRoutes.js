// @ts-check

import { inheritedSettings, readDays } from './tripDays.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripDays.js').Position} Position */
/**
 * @typedef {{ routeId: string, distanceKm: number, durationSeconds: number, points?: [number, number][] } & Record<string, any>} Route
 *   with its points once it was asked for by itself
 */
/** @typedef {{ routeId: string, route?: Route }} DayRoute `routeId` is '' until the change is saved that made it another one */

const pairOf = (/** @type {Position} */ { lat, lon }) => [lat, lon];

/**
 * All that shapes the route of a day, as text: where two say the same, the API answers the same route.
 *
 * @param {Trip} trip @param {{ day: import('./tripDays.js').Day, from: Position, to: Position }} reading
 */
function wishOf(trip, { day, from, to }) {
  if (day.lineId) return day.lineId;
  const settings = { ...inheritedSettings(trip, day.id), ...day };
  const { motorwayKm, motorwayAt, curvy, transfer, avoidTolls, avoidFerries, avoid } = settings;
  return JSON.stringify([
    [from, ...day.stops, to].map(pairOf),
    [motorwayKm, motorwayAt, curvy, transfer, avoidTolls, avoidFerries],
    avoid.map(pairOf),
  ]);
}

/** The days with a route, each with what shapes it. @param {Trip} trip */
export const routeWishes = (trip) =>
  new Map(
    readDays(trip)
      .filter(({ kind }) => kind === 'ride' || kind === 'loop')
      .map((reading) => [reading.day.id, wishOf(trip, reading)]),
  );

/**
 * The routes this page knows of a trip. They are kept by what shapes them, so a change that is taken
 * back, or a day that only moves, has its route again at once.
 */
export function createDayRoutes() {
  /** @type {Map<string, string>} */
  const idByWish = new Map();
  /** @type {Map<string, Route>} */
  const routeById = new Map();

  const dayRoute = (/** @type {string} */ wish) => {
    const routeId = idByWish.get(wish) ?? '';
    return { routeId, route: routeById.get(routeId) };
  };

  /** What of a route is known already stays: a summary takes no points away. @param {Route} route */
  const learnRoute = (route) => {
    routeById.set(route.routeId, { ...routeById.get(route.routeId), ...route });
  };

  return {
    learnRoute,

    /** What the API answered of the trip as it was sent or read. @param {Trip} trip @param {{ dayRoutes: { dayId: string, routeId: string }[], routes?: Route[] }} answer */
    learnTrip(trip, { dayRoutes, routes }) {
      const wishes = routeWishes(trip);
      for (const { dayId, routeId } of dayRoutes) {
        idByWish.set(String(wishes.get(dayId)), routeId);
      }
      routes?.forEach(learnRoute);
    },

    /** By day, for the days that have a route. @param {Trip} trip @returns {Map<string, DayRoute>} */
    routesOf: (trip) =>
      new Map([...routeWishes(trip)].map(([dayId, wish]) => [dayId, dayRoute(wish)])),
  };
}

/**
 * What to ask the API for: the days without a route, and of the selected one its points, as the others
 * have an outline that is enough for the map. A day whose change is not saved yet has to wait for that.
 *
 * @param {Map<string, DayRoute>} dayRoutes @param {{ selectedDayId: string }} selection
 * @returns {import('./routeQueue.js').Wish[]}
 */
export const missingRoutes = (dayRoutes, { selectedDayId }) =>
  [...dayRoutes].flatMap(([dayId, { routeId, route }]) => {
    const isEnough = route && (route.points || dayId !== selectedDayId);
    return routeId && !isEnough ? [{ dayId, routeId }] : [];
  });
