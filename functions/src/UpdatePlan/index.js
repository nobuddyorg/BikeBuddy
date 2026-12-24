'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const system = require('../lib/system');
const { readJsonBody } = require('../lib/jsonBody');
const { loadOwnedPlan } = require('../lib/ownedPlan');
const { refuseOverRate } = require('../lib/rateLimit');
const { planChangeSchema, changedPlanDocument, toPlanSummaryResponse } = require('../lib/plan');
const { ERROR_KEYS, error } = require('../lib/http');

// Another save or a delete can land between the read and this write.
async function replacePlan(container, { document, partitionKey, etag }) {
  try {
    await db.replaceItemIfMatch(container, { document, partitionKey, etag });
  } catch (replaceError) {
    if (replaceError.code === 412) return error(409, ERROR_KEYS.planChanged);
    if (replaceError.code === 404) return error(404, ERROR_KEYS.planNotFound);
    throw replaceError;
  }
  return { status: 200, jsonBody: toPlanSummaryResponse(document) };
}

async function updatePlan(
  request,
  {
    authenticate = authMiddleware.authenticate,
    plansContainer = db.plansContainer,
    rateLimiter = system.uploadRateLimiter,
    now = system.currentTime,
  } = {},
) {
  const guard = await loadOwnedPlan(request, { authenticate, plansContainer });
  if (guard.response) return guard.response;
  const throttled = refuseOverRate(rateLimiter, { userId: guard.user.userId, now: now() });
  if (throttled) return throttled;

  const change = planChangeSchema.safeParse(await readJsonBody(request));
  if (!change.success) return error(400, ERROR_KEYS.planInvalid);
  if (change.data.updatedAt !== guard.plan.updatedAt) return error(409, ERROR_KEYS.planChanged);

  return replacePlan(plansContainer(), {
    document: changedPlanDocument(guard.plan, { plan: change.data, updatedAt: now() }),
    partitionKey: guard.user.userId,
    etag: guard.plan._etag,
  });
}

apiRoute('UpdatePlan', {
  methods: ['put'],
  route: 'plans/{planId}',
  /* v8 ignore next */
  handler: (request) => updatePlan(request),
});

module.exports = { updatePlan };
