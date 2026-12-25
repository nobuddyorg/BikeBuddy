'use strict';

const { fakeToursContainer, fakeUsersContainer } = require('./cosmosContainer');

const MEBIBYTE = 1024 ** 2;

/** The limits item as stored, with a place for each of `riderIds`. */
const limitsItem = ({ riderIds = [], ...changes } = {}) => ({
  id: 'service.limits',
  schemaVersion: 1,
  riderLimit: 20,
  spaceLimitBytes: 250 * MEBIBYTE,
  paused: false,
  adminSeen: true,
  riders: riderIds.map((id) => ({ id, joinedAt: '2026-01-01T00:00:00.000Z', moreSpace: false })),
  ...changes,
});

/**
 * What decides whether a caller is a rider (lib/admittedRider.js): unless a test says otherwise, u1
 * and u2 are, and nobody's deletion is queued.
 */
function riderStores({ users = [{ id: 'u1' }, { id: 'u2' }], tours = [], queued = [] } = {}) {
  const stores = {
    users: fakeUsersContainer(users),
    tours: fakeToursContainer(tours),
    deletions: fakeUsersContainer(queued),
  };
  const collaborators = {
    usersContainer: () => stores.users,
    toursContainer: () => stores.tours,
    deletionsContainer: () => stores.deletions,
  };
  return { ...stores, collaborators };
}

/** Every place is taken, so whoever is not a rider yet is refused. */
const fullHouse = () => [limitsItem({ riderIds: ['u2'], riderLimit: 1 })];

const RIDERS_FULL = { status: 403, jsonBody: { error: 'errors.ridersFull' } };

module.exports = { MEBIBYTE, limitsItem, riderStores, fullHouse, RIDERS_FULL };
