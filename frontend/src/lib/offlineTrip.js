// @ts-check

import { activeDays, dayDates, readDays, routedDays } from './tripDays.js';
import { addDays } from './localDates.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripRoutes.js').Route} Route */
/** @typedef {Trip & { id: string, revision: number, updatedAt: string }} StoredTrip */
/** @typedef {{ collection: StoredTrip, dayRoutes: { dayId: string, routeId: string }[], routes: Route[] }} Answer as the API answers a trip */
/** @typedef {{ answer: Answer, copiedAt: Date }} Copy */
/** @typedef {import('./saveQueue.js').Unsaved<any>} Unsaved */

const DAYS_BEFORE = 7;
const DAYS_AFTER = 7;

/**
 * Whether a trip that begins on `startDate` is near enough to be kept for the road: from 7 days before
 * its first day until 7 days after its last. One without a date is not.
 *
 * @param {{ startDate?: string, dayCount: number }} trip @param {string} today where the rider is, 'YYYY-MM-DD'
 */
export const isNear = ({ startDate, dayCount }, today) =>
  startDate !== undefined &&
  today >= addDays(startDate, -DAYS_BEFORE) &&
  today <= addDays(startDate, dayCount - 1 + DAYS_AFTER);

/**
 * Whether this device holds a copy of the trip.
 *
 * @param {{ trip: Trip, today: string }} known `today` where the rider is, 'YYYY-MM-DD'
 */
export const isKeptOffline = ({ trip, today }) =>
  isNear({ startDate: trip.startDate, dayCount: activeDays(trip).length }, today);

/** What a rider may look for: where it starts, its days, stops and hotels. @param {Trip} trip */
function placesOf({ start, days, stays }) {
  const names = [
    start.name,
    ...days.flatMap(({ title, stops, end }) => [title, ...stops.map(({ name }) => name), end.name]),
    ...stays.flatMap(({ name, address }) => [name, address]),
  ];
  return [...new Set(names.flatMap((name) => name || []))];
}

/** As long as a day waits for its route, the trip has no length. @param {Trip} trip @param {Answer} answer */
function lengthOf(trip, { dayRoutes, routes }) {
  const kmById = new Map(routes.map(({ routeId, distanceKm }) => [routeId, distanceKm]));
  const routeIds = new Map(dayRoutes.map(({ dayId, routeId }) => [dayId, routeId]));
  const kilometres = routedDays(trip).map(({ id }) => kmById.get(String(routeIds.get(id))));
  if (kilometres.length === 0 || kilometres.includes(undefined)) return {};
  const km = kilometres.reduce((sum, length) => Number(sum) + Number(length), 0);
  return { distanceKm: Math.round(Number(km) * 10) / 10 };
}

/**
 * Which photo a trip has by itself is known to the API alone, so the listed one stays while there are rides;
 * that of a trip without rides can only be the rider's own.
 *
 * @param {string[]} tourIds @param {{ ownCoverUrl?: string, photoUrl?: string, listed?: { tourCount: number, coverUrl?: string } }} covers
 */
function coverOf(tourIds, { ownCoverUrl, photoUrl, listed }) {
  const isListedOwn = listed?.tourCount === 0;
  const ofPhoto = tourIds.length > 0 || isListedOwn ? (photoUrl ?? listed?.coverUrl) : undefined;
  const coverUrl = ownCoverUrl ?? ofPhoto;
  return coverUrl ? { coverUrl } : {};
}

/**
 * How the list of the API names it (functions/src/lib/collectionResponse.js).
 *
 * @param {Answer} answer
 * @param {{ ownCoverUrl?: string, photoUrl?: string, listed?: { tourCount: number, coverUrl?: string } }} [covers]
 *   the rider's own picture, the photo of a ride they have just chosen, and the trip as it is listed so far
 */
export function summaryOfTrip(answer, covers = {}) {
  const { collection: trip } = answer;
  const { id, kind, name, startDate, days, updatedAt, archived } = trip;
  const tourIds = days.flatMap((day) => day.tourIds ?? []);
  return {
    id,
    kind,
    name,
    ...(startDate && { startDate }),
    dayCount: days.length,
    ridesByDay: readDays(trip)
      .filter((day) => day.kind !== 'rest')
      .map(({ day }) => day.tourIds ?? []),
    ...lengthOf(trip, answer),
    places: placesOf(trip),
    tourCount: tourIds.length,
    tourIds,
    updatedAt,
    ...(archived && { archived }),
    ...coverOf(tourIds, covers),
  };
}

/**
 * The trip with all that is known of its routes, in the shape of an answer of the API, so that it is
 * read like one.
 *
 * @param {StoredTrip} trip @param {Map<string, import('./tripRoutes.js').DayRoute>} dayRoutes
 * @returns {Answer}
 */
export function answerOf(trip, dayRoutes) {
  const known = [...dayRoutes].flatMap(([dayId, { routeId, route }]) =>
    route ? [{ dayId, routeId, route }] : [],
  );
  return {
    collection: trip,
    dayRoutes: known.map(({ dayId, routeId }) => ({ dayId, routeId })),
    routes: known.map(({ route }) => route),
  };
}

/** The answer with the points that an older one knew of the same routes. @param {Answer} answer @param {Route[]} known @returns {Answer} */
export function withKnownPoints(answer, known) {
  const pointsById = new Map(known.map(({ routeId, points }) => [routeId, points]));
  return {
    ...answer,
    routes: answer.routes.map((route) => {
      const points = route.points ?? pointsById.get(route.routeId);
      return points ? { ...route, points } : route;
    }),
  };
}

/**
 * The days still to be ridden whose line is only an outline: a GPX file for the road needs all of it.
 *
 * @param {Answer} answer @param {string} today
 */
export function daysWithoutPoints({ collection, dayRoutes, routes }, today) {
  const dates = dayDates(collection);
  const outlined = routes.filter(({ points }) => !points).map(({ routeId }) => routeId);
  return dayRoutes
    .filter(({ dayId, routeId }) => outlined.includes(routeId) && String(dates.get(dayId)) >= today)
    .map(({ dayId }) => dayId);
}

const isOver = (/** @type {Copy} */ { answer: { collection } }, /** @type {string} */ today) =>
  String([...dayDates(collection).values()].at(-1)) < today;

const startOf = (/** @type {Copy} */ { answer: { collection } }) => String(collection.startDate);

/**
 * The trip a rider without a network wants to see: the one that runs, else the next, else the last.
 *
 * @template {Copy} C @param {C[]} copies at least one @param {string} today @returns {C}
 */
export function copyToOpen(copies, today) {
  const inOrder = copies.toSorted((one, other) => startOf(one).localeCompare(startOf(other)));
  return inOrder.find((copy) => !isOver(copy, today)) ?? inOrder[inOrder.length - 1];
}

/**
 * What several pages that are gone had not saved of one trip, in their order, as one: only the first
 * save under way keeps its id, by which the API knows it again.
 *
 * @param {Unsaved[]} kept at least one @returns {Unsaved}
 */
export function joinUnsaved([first, ...others]) {
  const later = others.flatMap(({ sending, open }) => [...(sending?.operations ?? []), ...open]);
  return { sending: first.sending, open: [...first.open, ...later] };
}
