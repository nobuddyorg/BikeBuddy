'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const system = require('../lib/system');
const { readJsonBody } = require('../lib/jsonBody');
const { refusePendingDeletion } = require('../lib/pendingDeletion');
const { refuseOverRate } = require('../lib/rateLimit');
const {
  MAX_PLANS_PER_USER,
  planSchema,
  newPlanDocument,
  toPlanSummaryResponse,
} = require('../lib/plan');
const { ERROR_KEYS, unauthorized, error } = require('../lib/http');

const OWN_IDS_QUERY = 'SELECT c.id FROM c WHERE c.userId = @userId';

// Saves at the same moment each count before the others, so a burst can pass the limit by a few.
async function hasMaximumPlans(container, userId) {
  const plans = await db.queryUserItems(container, { userId, query: OWN_IDS_QUERY });
  return plans.length >= MAX_PLANS_PER_USER;
}

async function createPlan(
  request,
  {
    authenticate = authMiddleware.authenticate,
    deletionsContainer = db.deletionsContainer,
    plansContainer = db.plansContainer,
    rateLimiter = system.uploadRateLimiter,
    newId = system.newId,
    now = system.currentTime,
  } = {},
) {
  const user = await authenticate(request);
  if (!user) return unauthorized();
  const refused = await refusePendingDeletion(user, deletionsContainer);
  if (refused) return refused;
  const { userId } = user;
  const throttled = refuseOverRate(rateLimiter, { userId, now: now() });
  if (throttled) return throttled;

  const plan = planSchema.safeParse(await readJsonBody(request));
  if (!plan.success) return error(400, ERROR_KEYS.planInvalid);
  if (await hasMaximumPlans(plansContainer(), userId)) return error(400, ERROR_KEYS.planLimit);

  const planId = newId();
  const document = newPlanDocument({ planId, userId, plan: plan.data, createdAt: now() });
  await db.createItem(plansContainer(), document);

  return {
    status: 201,
    headers: { Location: `/api/v1/plans/${planId}` },
    jsonBody: toPlanSummaryResponse(document),
  };
}

apiRoute('CreatePlan', {
  methods: ['post'],
  route: 'plans',
  /* v8 ignore next */
  handler: (request) => createPlan(request),
});

module.exports = { createPlan };
