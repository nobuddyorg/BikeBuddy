// @ts-check
'use strict';

const { loadRider } = require('./admittedRider');
const { ERROR_KEYS, error } = require('./http');
const { loadOwnedCollection } = require('./ownedCollection');

/**
 * The trip a rider named, for what costs the shared routing server something: refused as
 * `loadRider` does, then as `loadOwnedCollection`, and 404 for a collection, which has no days.
 *
 * @param {any} request
 * @param {{ collectionsContainer: () => any, authenticate: any, deletionsContainer: any,
 *   usersContainer: any, toursContainer: any, now: () => Date }} stores
 * @returns {Promise<{ response: object, userId?: undefined, trip?: undefined } |
 *   { response?: undefined, userId: string, trip: any }>} `userId` is the token's
 */
async function loadOwnedTrip(request, { collectionsContainer, ...riderStores }) {
  const rider = await loadRider(request, riderStores);
  if ('response' in rider) return rider;
  // Not authenticated twice, which would count as two requests.
  const authenticate = async () => rider.user;
  const guard = await loadOwnedCollection(request, { authenticate, collectionsContainer });
  if ('response' in guard) return guard;
  const { user, collection } = guard;
  if (collection.kind !== 'trip') return { response: error(404, ERROR_KEYS.collectionNotFound) };
  return { userId: user.userId, trip: collection };
}

module.exports = { loadOwnedTrip };
