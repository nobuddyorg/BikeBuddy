'use strict';

const { versionedRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const system = require('../lib/system');
const { readJsonBody } = require('../lib/jsonBody');
const { loadAdmin } = require('../lib/loadAdmin');
const { limitsChangeSchema, revisionOf, toLimitsResponse } = require('../lib/riderLimits');
const { changeLimits } = require('../lib/serviceLimits');
const { ERROR_KEYS, error } = require('../lib/http');

// Lowering a limit removes nobody: it only counts for whoever comes, or uploads, next.
async function updateLimits(
  request,
  {
    authenticate = authMiddleware.authenticate,
    usersContainer = db.usersContainer,
    now = system.currentTime,
  } = {},
) {
  const guard = await loadAdmin(request, { authenticate, usersContainer });
  if (guard.response) return guard.response;

  const parsed = limitsChangeSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) return error(400, ERROR_KEYS.limitsInvalid);
  const { revision, ...change } = parsed.data;

  const limits = await changeLimits({ usersContainer, now }, (current) =>
    revisionOf(current) === revision ? { ...current, ...change } : current,
  );
  // A change sent again after its answer got lost finds its own values, which is no conflict.
  const applied = Object.entries(change).every(([field, value]) => limits[field] === value);
  if (!applied) return error(409, ERROR_KEYS.limitsChanged);

  return { status: 200, jsonBody: toLimitsResponse(limits) };
}

versionedRoute('UpdateLimits', {
  methods: ['patch'],
  route: 'admin/limits',
  /* v8 ignore next */
  handler: (request) => updateLimits(request),
});

module.exports = { updateLimits };
