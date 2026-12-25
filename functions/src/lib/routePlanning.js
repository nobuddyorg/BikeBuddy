// @ts-check
'use strict';

const { ERROR_KEYS, error } = require('./http');
const { refuseOverRate, tooManyRequests } = require('./rateLimit');
const { NoRouteError, RoutingUnavailableError } = require('./valhalla');

const RETRY_AFTER_OUTAGE_SECONDS = '30';
const RETRY_AFTER_RUNNING_PLAN_SECONDS = 5;

function routingFailure(failure, warn) {
  if (failure instanceof NoRouteError) return error(400, ERROR_KEYS.routeNotFound);
  if (!(failure instanceof RoutingUnavailableError)) throw failure;
  warn(failure);
  return {
    ...error(503, ERROR_KEYS.routingUnavailable),
    headers: { 'Retry-After': RETRY_AFTER_OUTAGE_SECONDS },
  };
}

/**
 * Answers with `work()`, which asks the shared routing server: one at a time for each rider, within
 * their rate, and with the answer for a route there is none for or a server that is down.
 *
 * @param {string} userId
 * @param {{ planSlots: ReturnType<typeof import('./riderSlots').createRiderSlots>,
 *   rateLimiter: ReturnType<typeof import('./rateLimit').createRateLimiter>, now: () => Date,
 *   warn: (failure: Error) => void, work: () => Promise<object> }} plan
 */
function answerFromRouting(userId, { planSlots, rateLimiter, now, warn, work }) {
  const errorKey = ERROR_KEYS.routeRateLimited;
  return planSlots.run(userId, {
    refusal: tooManyRequests(errorKey, RETRY_AFTER_RUNNING_PLAN_SECONDS),
    work: async () => {
      const throttled = refuseOverRate(rateLimiter, { userId, now: now(), errorKey });
      if (throttled) return throttled;
      try {
        return await work();
      } catch (failure) {
        return routingFailure(failure, warn);
      }
    },
  });
}

module.exports = { answerFromRouting };
