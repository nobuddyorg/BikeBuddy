'use strict';

const { versionedRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const system = require('../lib/system');
const { loadAdmin } = require('../lib/loadAdmin');
const { toLimitsResponse } = require('../lib/riderLimits');
const { repairRiders } = require('../lib/serviceLimits');
const { settleAllLimited } = require('../lib/settle');
const { isAdmin } = require('../lib/userProfile');
const { readUsage } = require('../lib/userQuota');

const USAGE_CONCURRENCY = 5;

/** All the operator learns of a rider: no address, and of rides and photos nothing but their size. */
const toRiderResponse = (rider, { user, usage }) => ({
  id: rider.id,
  name: user?.name ?? null,
  joinedAt: rider.joinedAt,
  usedBytes: usage.storedBytes,
  moreSpace: rider.moreSpace,
  isAdmin: isAdmin(user),
});

async function getRiders(
  request,
  {
    authenticate = authMiddleware.authenticate,
    usersContainer = db.usersContainer,
    toursContainer = db.toursContainer,
    now = system.currentTime,
  } = {},
) {
  const guard = await loadAdmin(request, { authenticate, usersContainer });
  if (guard.response) return guard.response;

  const { limits, users } = await repairRiders({ usersContainer, now });
  const usersById = new Map(users.map((user) => [user.id, user]));
  const riders = await settleAllLimited(
    limits.riders.map((rider) => async () => {
      const usage = await readUsage({ userId: rider.id, toursContainer });
      return toRiderResponse(rider, { user: usersById.get(rider.id), usage });
    }),
    { limit: USAGE_CONCURRENCY, failureMessage: 'The space of some riders was not read' },
  );

  return { status: 200, jsonBody: { limits: toLimitsResponse(limits), riders } };
}

versionedRoute('GetRiders', {
  methods: ['get'],
  route: 'admin/riders',
  /* v8 ignore next */
  handler: (request) => getRiders(request),
});

module.exports = { getRiders };
