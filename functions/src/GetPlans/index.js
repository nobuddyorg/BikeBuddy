'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const { unauthorized } = require('../lib/http');
const { toPlanSummaryResponse } = require('../lib/plan');

// The list projection: points stays out of list responses.
const LIST_QUERY =
  'SELECT c.id, c.name, c.updatedAt, c.route, c.stops ' +
  'FROM c WHERE c.userId = @userId ORDER BY c.updatedAt DESC';

async function getPlans(
  request,
  { authenticate = authMiddleware.authenticate, plansContainer = db.plansContainer } = {},
) {
  const user = await authenticate(request);
  if (!user) return unauthorized();

  const plans = await db.queryUserItems(plansContainer(), {
    userId: user.userId,
    query: LIST_QUERY,
  });
  return { status: 200, jsonBody: plans.map(toPlanSummaryResponse) };
}

apiRoute('GetPlans', {
  methods: ['get'],
  route: 'plans',
  /* v8 ignore next */
  handler: (request) => getPlans(request),
});

module.exports = { getPlans };
