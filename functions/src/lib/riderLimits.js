// @ts-check
'use strict';

const { z } = require('zod');
const { ERROR_KEYS } = require('./http');
const { LIMITS_SCHEMA_VERSION } = require('./schemaVersion');

// The dot keeps it apart from every rider: no token subject has one, and the deletion job refuses it.
const LIMITS_ID = 'service.limits';
const MEBIBYTE = 1024 ** 2;
const DEFAULT_LIMITS = Object.freeze({
  riderLimit: 20,
  spaceLimitBytes: 250 * MEBIBYTE,
  paused: false,
});
// A place taken by a sign-up that never got its document is given up after this long.
const PLACE_WITHOUT_DOCUMENT_MS = 60 * 60 * 1000;

// Hard bounds, for the admin page and a hand edit alike: no typo may open the purse.
const limitsSchema = z.object({
  riderLimit: z.number().int().min(1).max(100),
  spaceLimitBytes: z
    .number()
    .int()
    .min(50 * MEBIBYTE)
    .max(5 * 1024 * MEBIBYTE),
  paused: z.boolean(),
});
const storedLimitsSchema = limitsSchema.extend({
  adminSeen: z.boolean(),
  riders: z.array(z.object({ id: z.string(), joinedAt: z.string(), moreSpace: z.boolean() })),
});
// `revision` as the admin page read it: a change to limits changed since is refused.
const limitsChangeSchema = limitsSchema
  .partial()
  .extend({ revision: z.string() })
  .refine((change) => Object.keys(change).length > 1);

/** @typedef {{ id: string, joinedAt: string, moreSpace: boolean }} Rider */
/** @typedef {z.infer<typeof storedLimitsSchema> & { id: string, _etag: string }} Limits */
/** @typedef {{ id: string, name?: string | null, createdAt?: string, role?: string }} User */

/** @param {unknown} item */
const isReadable = (item) => storedLimitsSchema.safeParse(item).success;

/** @param {{ id: string, joinedAt: string }} place @returns {Rider} */
const newRider = ({ id, joinedAt }) => ({ id, joinedAt, moreSpace: false });

/**
 * Everybody with a document in `users`, which also holds the limits themselves.
 *
 * @param {User[]} users @param {Date} now
 */
const ridersOf = (users, now) =>
  users
    .filter(({ id }) => id !== LIMITS_ID)
    .map(({ id, createdAt }) => newRider({ id, joinedAt: createdAt ?? now.toISOString() }));

/** @param {{ users: User[], now: Date }} known */
const newLimits = ({ users, now }) => ({
  id: LIMITS_ID,
  schemaVersion: LIMITS_SCHEMA_VERSION,
  ...DEFAULT_LIMITS,
  adminSeen: false,
  riders: ridersOf(users, now),
});

/** @param {Limits} limits @param {string} riderId */
const riderOf = (limits, riderId) => limits.riders.find(({ id }) => id === riderId);

/**
 * @param {Limits} limits @param {string} riderId
 * @returns {string} the error key refusing a new rider, or '' for one who has a place or may take one
 */
function admissionRefusal(limits, riderId) {
  if (riderOf(limits, riderId)) return '';
  if (limits.paused) return ERROR_KEYS.ridersPaused;
  return limits.riders.length < limits.riderLimit ? '' : ERROR_KEYS.ridersFull;
}

// Each change answers the very same object when there is nothing to store.

/** @param {Limits} limits @param {{ id: string, joinedAt: string }} place */
const withRider = (limits, place) =>
  riderOf(limits, place.id) ? limits : { ...limits, riders: [...limits.riders, newRider(place)] };

/** @param {Limits} limits @param {string} riderId */
const withoutRider = (limits, riderId) =>
  riderOf(limits, riderId)
    ? { ...limits, riders: limits.riders.filter(({ id }) => id !== riderId) }
    : limits;

/** @param {Limits} limits @param {{ riderId: string, moreSpace: boolean }} change */
const withMoreSpace = (limits, { riderId, moreSpace }) =>
  riderOf(limits, riderId)
    ? {
        ...limits,
        riders: limits.riders.map((rider) =>
          rider.id === riderId ? { ...rider, moreSpace } : rider,
        ),
      }
    : limits;

/** @param {Limits} limits */
const withAdminSeen = (limits) => (limits.adminSeen ? limits : { ...limits, adminSeen: true });

/**
 * The list brought in line with the documents there are: who has one has a place, whoever has had
 * none for an hour has not.
 *
 * @param {Limits} limits @param {{ users: User[], now: Date }} known
 */
function withKnownRiders(limits, { users, now }) {
  const existing = ridersOf(users, now);
  const existingIds = new Set(existing.map(({ id }) => id));
  const kept = limits.riders.filter(
    ({ id, joinedAt }) =>
      existingIds.has(id) || now.getTime() - Date.parse(joinedAt) <= PLACE_WITHOUT_DOCUMENT_MS,
  );
  const missing = existing.filter(({ id }) => !riderOf(limits, id));
  if (missing.length === 0 && kept.length === limits.riders.length) return limits;
  return { ...limits, riders: [...kept, ...missing] };
}

/** The limits' own values, not the item's ETag: a sign-up meanwhile makes no change stale. */
const revisionOf = (/** @type {Limits} */ { riderLimit, spaceLimitBytes, paused }) =>
  [riderLimit, spaceLimitBytes, paused].join('-');

/** @param {Limits} limits */
const toLimitsResponse = (limits) => ({
  riderLimit: limits.riderLimit,
  spaceLimitBytes: limits.spaceLimitBytes,
  paused: limits.paused,
  revision: revisionOf(limits),
});

module.exports = {
  LIMITS_ID,
  limitsChangeSchema,
  isReadable,
  newLimits,
  riderOf,
  admissionRefusal,
  withRider,
  withoutRider,
  withMoreSpace,
  withAdminSeen,
  withKnownRiders,
  revisionOf,
  toLimitsResponse,
};
