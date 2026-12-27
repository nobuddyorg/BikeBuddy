// Writes the copies of trips on this device: of the open one with all that is known of it, and of the
// others that are near, once the list says that they have changed.
import {
  copyToOpen,
  daysWithoutPoints,
  isKeptOffline,
  isNear,
  summaryOfTrip,
  withKnownPoints,
} from '../lib/offlineTrip.js';
import { fetchCollection } from './collectionRequests.js';
import { localToday } from './localToday.js';
import { offline } from './offlineState.js';
import { offlineStore } from './offlineStore.js';
import { riderId } from './rider.js';
import { state } from './state.js';
import { requestDayRoute } from './tripRequests.js';

/** @typedef {import('../lib/offlineTrip.js').Answer} Answer */

/** The copies that are still due; the others go. @param {string} ownerId whose they are */
export async function dueCopies(ownerId) {
  const copies = await offlineStore.trips.of(ownerId);
  const isDue = ({ answer }) => isKeptOffline({ trip: answer.collection, today: localToday() });
  await Promise.all(
    copies.filter((copy) => !isDue(copy)).map(({ id }) => offlineStore.trips.remove(id)),
  );
  return copies.filter(isDue);
}

/** In the place of the list that no network brings. @param {any[]} copies at least one @returns {any} the one to open */
export function listCopies(copies) {
  state.trips = copies.map(({ answer }) => summaryOfTrip(answer));
  return copyToOpen(copies, localToday());
}

let last = Promise.resolve();

/** One after the other, so that no copy is written again after it was dropped. @template T @param {() => Promise<T>} step @returns {Promise<T>} */
function inTurn(step) {
  const done = last.then(step);
  last = done.then(
    () => {},
    () => {},
  );
  return done;
}

/** For a trip that is gone. @param {string} tripId */
export const dropCopy = (tripId) => inTurn(() => offlineStore.trips.remove(tripId));

async function copyOf(tripId) {
  const copies = await offlineStore.trips.of(riderId());
  return copies.find(({ id }) => id === tripId);
}

/**
 * In the place of the one before, whose points of the same routes it keeps.
 *
 * @param {{ answer: Answer, copiedAt: Date, forecast?: object, closures?: [string, object][] }} copy
 * @returns {Promise<Answer>} as it was written
 */
export const writeCopy = ({ answer, copiedAt, forecast, closures }) =>
  inTurn(async () => {
    const { id } = answer.collection;
    const before = await copyOf(id);
    const complete = withKnownPoints(answer, before?.answer.routes ?? []);
    await offlineStore.trips.put({
      id,
      riderId: riderId(),
      riderName: state.user.name ?? '',
      answer: complete,
      copiedAt,
      forecast: forecast ?? before?.forecast,
      closures: closures ?? before?.closures ?? [],
    });
    return complete;
  });

/**
 * Asks for the lines of the days ahead of which only an outline is known. The API has them, so none is
 * calculated; one after the other, as it answers a rider one at a time.
 *
 * @param {Answer} answer
 * @param {{ learn: (route: import('../lib/tripRoutes.js').Route) => unknown, isWanted: () => boolean }} use
 */
export async function askForPoints(answer, { learn, isWanted }) {
  for (const dayId of daysWithoutPoints(answer, localToday())) {
    if (offline.since() || !isWanted()) return;
    const { answer: route } = await requestDayRoute(answer.collection.id, { dayId });
    // Busy, or gone: the next time will do.
    if (!route || !isWanted()) return;
    await learn(route);
  }
}

async function copyListed({ id }) {
  const { answer } = await fetchCollection(id);
  // Opened meanwhile, its panel writes the copy.
  const isWanted = () => state.user && id !== state.openCollectionId;
  if (!answer || !isWanted()) return;
  // The list counts days that are skipped as well, as after "End the trip here".
  if (!isKeptOffline({ trip: answer.collection, today: localToday() })) return;
  const copiedAt = new Date();
  let known = await writeCopy({ answer, copiedAt });
  await askForPoints(known, {
    isWanted,
    learn: async (route) => {
      const routes = known.routes.with(
        known.routes.findIndex(({ routeId }) => routeId === route.routeId),
        route,
      );
      known = await writeCopy({ answer: { ...known, routes }, copiedAt });
    },
  });
}

/** After the list was read: deletes the copies that are no longer due, and renews those that are old. */
export async function refreshCopies() {
  const copies = await offlineStore.trips.of(riderId());
  const near = state.trips.filter((trip) => isNear(trip, localToday()));
  const over = copies.filter((copy) => !near.some(({ id }) => id === copy.id));
  await Promise.all(over.map(({ id }) => offlineStore.trips.remove(id)));
  const isCopied = ({ id, updatedAt }) =>
    copies.some((copy) => copy.id === id && copy.answer.collection.updatedAt === updatedAt);
  for (const trip of near.filter((listed) => !isCopied(listed))) {
    if (offline.since() || !state.user) return;
    if (trip.id !== state.openCollectionId) await copyListed(trip);
  }
}
