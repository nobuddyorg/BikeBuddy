'use strict';

// The one limits item every spec's riders share: room for all of them, whatever a run that stopped
// early left behind, and the space limit in force from the start, since each sees its own in /me.

const db = require('../../src/lib/db');
const { LIMITS_ID } = require('../../src/lib/riderLimits');
const { limitsItem } = require('../fakes/riderStores');

const MOST_RIDERS = 100;

const openForSpecs = () =>
  db.upsertItem(db.usersContainer(), limitsItem({ riderLimit: MOST_RIDERS }));

/** The next request makes a new one, from the riders there are then. */
const removeLimits = () =>
  db.deleteItemIfExists(db.usersContainer(), { id: LIMITS_ID, partitionKey: LIMITS_ID });

module.exports = { openForSpecs, removeLimits };
