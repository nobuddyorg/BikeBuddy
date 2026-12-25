// @ts-check
'use strict';

const { ERROR_KEYS, error } = require('./http');

// A tour with its 20 photos is 21 uploads: five of those an hour, then one every 36 seconds.
const UPLOADS_PER_HOUR = 100;
// Deleted uploads leave the space limit, but are billed for up to 28 more days: 2 GB at once,
// enough to import a long ride history, then 1 GB a day.
const FULL_UPLOAD_BYTES = Object.freeze({ atOnce: 2 * 1024 ** 3, perDay: 1024 ** 3 });
// For a rider under the space limit: what fills it at once, then a fifth of it a day.
const SMALL_UPLOAD_BYTES = Object.freeze({ atOnce: 250 * 1024 ** 2, perDay: 50 * 1024 ** 2 });
// Any request of a signed-in rider: opening the app and paging through it takes a few dozen.
const REQUEST_LIMITS = Object.freeze({ capacity: 600, refillIntervalMs: 10 * 1000 });
// How often a rider over it is asked for the admin role, which has no such limit.
const ROLE_CHECK_LIMITS = Object.freeze({ capacity: 1, refillIntervalMs: 60 * 1000 });
// A collection saves by itself while it is changed: 300 at once, then one every 12 seconds.
const COLLECTION_SAVES_PER_HOUR = 300;
// The costliest read, one for each visit and opened collection: 60 at once, then one a minute.
const MAP_LOAD_LIMITS = Object.freeze({ capacity: 60, refillIntervalMs: 60 * 1000 });
// An export reads the whole account, up to about 100 MB: 5 at once, then one every 10 minutes.
const EXPORT_LIMITS = Object.freeze({ capacity: 5, refillIntervalMs: 10 * 60 * 1000 });
// Every moved stop plans again: a burst of 60, then one every 30 seconds.
const ROUTE_PLAN_LIMITS = Object.freeze({ capacity: 60, refillIntervalMs: 30 * 1000 });
// Every search and every named stop asks once: a burst of 60, then one every 30 seconds.
const PLACE_LOOKUP_LIMITS = Object.freeze({ capacity: 60, refillIntervalMs: 30 * 1000 });
const UPLOAD_VARIABLE = 'UPLOAD_RATE_LIMIT_PER_HOUR';
const DOWNLOAD_VARIABLE = 'DOWNLOAD_RATE_LIMIT_PER_HOUR';
const POSITIVE_INTEGER = /^[1-9]\d*$/;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
// Past this many riders in one instance, the least recently seen is forgotten (a full bucket).
const MAX_TRACKED_KEYS = 10000;

/**
 * A token bucket per key, in this instance's memory: with several Flex instances a rider can get
 * up to that many times the rate, which maximum_instance_count bounds (#549).
 *
 * @param {{ capacity: number, refillIntervalMs: number, maxKeys?: number }} options
 */
function createRateLimiter({ capacity, refillIntervalMs, maxKeys = MAX_TRACKED_KEYS }) {
  const buckets = new Map();

  /**
   * Spends `cost` tokens of `key`'s bucket at `nowMs`, or none if it holds fewer.
   *
   * @param {string} key
   * @param {{ nowMs: number, cost?: number }} spending
   * @returns {{ allowed: true } | { allowed: false, retryAfterSeconds: number }}
   */
  function take(key, { nowMs, cost = 1 }) {
    const bucket = buckets.get(key) ?? { tokens: capacity, updatedAt: nowMs };
    const tokens = Math.min(
      capacity,
      bucket.tokens + (nowMs - bucket.updatedAt) / refillIntervalMs,
    );
    buckets.delete(key);
    if (tokens < cost) {
      buckets.set(key, { tokens, updatedAt: nowMs });
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil(((cost - tokens) * refillIntervalMs) / 1000),
      };
    }
    buckets.set(key, { tokens: tokens - cost, updatedAt: nowMs });
    if (buckets.size > maxKeys) buckets.delete(buckets.keys().next().value);
    return { allowed: true };
  }

  return { take };
}

const perHour = (/** @type {number} */ requests) => ({
  capacity: requests,
  refillIntervalMs: HOUR_MS / requests,
});

/**
 * The limits a `variable` sets per hour, or the defaults. Only local stacks set one, since they run
 * every test as one dev user (scripts/development/start-backend.sh); a malformed value fails.
 *
 * @param {Record<string, string | undefined>} environment
 * @param {{ variable: string, defaults: { capacity: number, refillIntervalMs: number } }} setting
 */
function configuredLimits(environment, { variable, defaults }) {
  const configured = environment[variable];
  if (configured === undefined) return defaults;
  if (!POSITIVE_INTEGER.test(configured)) {
    throw new Error(`${variable} must be a positive integer, not "${configured}"`);
  }
  return perHour(Number(configured));
}

/** @param {Record<string, string | undefined>} environment */
const uploadRateLimits = (environment) =>
  configuredLimits(environment, {
    variable: UPLOAD_VARIABLE,
    defaults: perHour(UPLOADS_PER_HOUR),
  });

/** @param {Record<string, string | undefined>} environment */
const collectionSaveLimits = (environment) =>
  configuredLimits(environment, {
    variable: UPLOAD_VARIABLE,
    defaults: perHour(COLLECTION_SAVES_PER_HOUR),
  });

/** @param {Record<string, string | undefined>} environment */
const mapLoadLimits = (environment) =>
  configuredLimits(environment, {
    variable: DOWNLOAD_VARIABLE,
    defaults: MAP_LOAD_LIMITS,
  });

/** @param {Record<string, string | undefined>} environment */
const exportLimits = (environment) =>
  configuredLimits(environment, {
    variable: DOWNLOAD_VARIABLE,
    defaults: EXPORT_LIMITS,
  });

/** @param {Record<string, string | undefined>} environment */
const requestLimits = (environment) =>
  configuredLimits(environment, {
    variable: 'REQUEST_RATE_LIMIT_PER_HOUR',
    defaults: REQUEST_LIMITS,
  });

/**
 * An upload allowance in bytes, which grows with the upload budget where a local stack raises it.
 *
 * @param {Record<string, string | undefined>} environment
 * @param {{ atOnce: number, perDay: number }} allowance
 */
function uploadByteLimits(environment, { atOnce, perDay }) {
  const scale = uploadRateLimits(environment).capacity / UPLOADS_PER_HOUR;
  return {
    capacity: atOnce * scale,
    refillIntervalMs: DAY_MS / (perDay * scale),
  };
}

/** Thrown where no handler can answer yet: while the caller is being authenticated. */
class TooManyRequestsError extends Error {
  /** @param {string} errorKey @param {number} retryAfterSeconds */
  constructor(errorKey, retryAfterSeconds) {
    super(errorKey);
    this.errorKey = errorKey;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * @param {string} errorKey
 * @param {number} retryAfterSeconds
 */
const tooManyRequests = (errorKey, retryAfterSeconds) => ({
  ...error(429, errorKey),
  headers: { 'Retry-After': String(retryAfterSeconds) },
});

/**
 * @param {{ take: ReturnType<typeof createRateLimiter>['take'] }} limiter
 * @param {{ userId: string, now: Date, cost?: number, errorKey?: string }} request
 * @returns {object | null} the 429 to send, or null to carry on
 */
function refuseOverRate(limiter, { userId, now, cost = 1, errorKey = ERROR_KEYS.rateLimited }) {
  const outcome = limiter.take(userId, { nowMs: now.getTime(), cost });
  return outcome.allowed ? null : tooManyRequests(errorKey, outcome.retryAfterSeconds);
}

module.exports = {
  UPLOADS_PER_HOUR,
  ROUTE_PLAN_LIMITS,
  PLACE_LOOKUP_LIMITS,
  FULL_UPLOAD_BYTES,
  SMALL_UPLOAD_BYTES,
  ROLE_CHECK_LIMITS,
  TooManyRequestsError,
  createRateLimiter,
  uploadRateLimits,
  uploadByteLimits,
  collectionSaveLimits,
  mapLoadLimits,
  exportLimits,
  requestLimits,
  tooManyRequests,
  refuseOverRate,
};
