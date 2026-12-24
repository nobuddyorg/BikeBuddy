'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const { loadOwnedPlan } = require('../lib/ownedPlan');
const { toPlanResponse } = require('../lib/plan');

async function getPlan(
  request,
  { authenticate = authMiddleware.authenticate, plansContainer = db.plansContainer } = {},
) {
  const guard = await loadOwnedPlan(request, { authenticate, plansContainer });
  if (guard.response) return guard.response;

  return { status: 200, jsonBody: toPlanResponse(guard.plan) };
}

apiRoute('GetPlan', {
  methods: ['get'],
  route: 'plans/{planId}',
  /* v8 ignore next */
  handler: (request) => getPlan(request),
});

module.exports = { getPlan };
