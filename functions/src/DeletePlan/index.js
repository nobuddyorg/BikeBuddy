'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const { loadOwnedPlan } = require('../lib/ownedPlan');

async function deletePlan(
  request,
  { authenticate = authMiddleware.authenticate, plansContainer = db.plansContainer } = {},
) {
  const guard = await loadOwnedPlan(request, { authenticate, plansContainer });
  if (guard.response) return guard.response;

  await db.deleteItemIfExists(plansContainer(), {
    id: guard.plan.id,
    partitionKey: guard.user.userId,
  });
  return { status: 204 };
}

apiRoute('DeletePlan', {
  methods: ['delete'],
  route: 'plans/{planId}',
  /* v8 ignore next */
  handler: (request) => deletePlan(request),
});

module.exports = { deletePlan };
