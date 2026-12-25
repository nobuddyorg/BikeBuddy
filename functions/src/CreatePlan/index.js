'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const system = require('../lib/system');
const { readJsonBody } = require('../lib/jsonBody');
const { loadRider } = require('../lib/admittedRider');
const { refuseOverRate } = require('../lib/rateLimit');
const {
  MAX_PLANS_PER_USER,
  newPlanSchema,
  newPlanDocument,
  toPlanSummaryResponse,
} = require('../lib/plan');
const { ERROR_KEYS, error } = require('../lib/http');

const OWN_IDS_QUERY = 'SELECT c.id FROM c WHERE c.userId = @userId';

// Saves at the same moment each count before the others, so a burst can pass the limit by a few.
async function isOverLimit(container, { planId, userId }) {
  const plans = await db.queryUserItems(container, { userId, query: OWN_IDS_QUERY });
  return plans.length >= MAX_PLANS_PER_USER && !plans.some(({ id }) => id === planId);
}

// An id counts within the caller's partition only: another rider's plan of that id is never met.
async function storeNewPlan(container, document) {
  try {
    await db.createItem(container, document);
  } catch (createError) {
    if (createError.code === 409) return error(409, ERROR_KEYS.planChanged);
    throw createError;
  }
  return {
    status: 201,
    headers: { Location: `/api/v1/plans/${document.id}` },
    jsonBody: toPlanSummaryResponse(document),
  };
}

async function createPlan(
  request,
  {
    authenticate = authMiddleware.authenticate,
    deletionsContainer = db.deletionsContainer,
    usersContainer = db.usersContainer,
    toursContainer = db.toursContainer,
    plansContainer = db.plansContainer,
    rateLimiter = system.uploadRateLimiter,
    now = system.currentTime,
  } = {},
) {
  const guard = await loadRider(request, {
    authenticate,
    deletionsContainer,
    usersContainer,
    toursContainer,
    now,
  });
  if (guard.response) return guard.response;
  const { userId } = guard.user;
  const throttled = refuseOverRate(rateLimiter, { userId, now: now() });
  if (throttled) return throttled;

  const creation = newPlanSchema.safeParse(await readJsonBody(request));
  if (!creation.success) return error(400, ERROR_KEYS.planInvalid);
  const { id: planId, ...plan } = creation.data;
  if (await isOverLimit(plansContainer(), { planId, userId })) {
    return error(400, ERROR_KEYS.planLimit);
  }
  return storeNewPlan(
    plansContainer(),
    newPlanDocument({ planId, userId, plan, createdAt: now() }),
  );
}

apiRoute('CreatePlan', {
  methods: ['post'],
  route: 'plans',
  /* v8 ignore next */
  handler: (request) => createPlan(request),
});

module.exports = { createPlan };
