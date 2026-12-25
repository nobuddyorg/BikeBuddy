// @ts-check
'use strict';

const { TooManyRequestsError } = require('./rateLimit');
const { ERROR_KEYS } = require('./http');

/**
 * Bounds what one account can make the database do, whichever endpoints it calls; not for the
 * admin. The role is looked up only past the limit, and at most as often as `roleChecks` allows, so
 * that a flood costs no reads.
 *
 * @typedef {ReturnType<typeof import('./rateLimit').createRateLimiter>} RateLimiter
 * @param {{ requests: RateLimiter, roleChecks: RateLimiter,
 *   isAdmin: (userId: string) => Promise<boolean> }} options
 */
function createRequestGate({ requests, roleChecks, isAdmin }) {
  /** @type {Map<string, Promise<boolean>>} one entry per caller ever over the limit */
  const answers = new Map();

  /** @param {string} userId @param {number} nowMs */
  function isExempt(userId, nowMs) {
    if (roleChecks.take(userId, { nowMs }).allowed) answers.set(userId, isAdmin(userId));
    return answers.get(userId);
  }

  /**
   * @param {string} userId @param {number} nowMs
   * @throws {TooManyRequestsError} which every route answers with a 429
   */
  async function admit(userId, nowMs) {
    const outcome = requests.take(userId, { nowMs });
    if (outcome.allowed || (await isExempt(userId, nowMs))) return;
    throw new TooManyRequestsError(ERROR_KEYS.requestRateLimited, outcome.retryAfterSeconds);
  }

  return { admit };
}

module.exports = { createRequestGate };
