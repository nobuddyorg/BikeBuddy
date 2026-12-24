// @ts-check
'use strict';

const { ERROR_KEYS, unauthorized, error } = require('./http');
const { readItem } = require('./db');
const { invalidIdParams } = require('./validation');

/**
 * 401 without a caller, 400 for a malformed id before any read, 404 outside the caller's partition.
 *
 * @returns {Promise<{ response: object } | { user: { userId: string }, plan: any }>}
 */
async function loadOwnedPlan(request, { authenticate, plansContainer }) {
  const user = await authenticate(request);
  if (!user) return { response: unauthorized() };

  const { planId } = request.params;
  const [invalidParam] = invalidIdParams({ planId });
  if (invalidParam) return { response: error(400, ERROR_KEYS.invalidId) };

  const plan = await readItem(plansContainer(), { id: planId, partitionKey: user.userId });
  if (!plan) return { response: error(404, ERROR_KEYS.planNotFound) };

  return { user, plan };
}

module.exports = { loadOwnedPlan };
