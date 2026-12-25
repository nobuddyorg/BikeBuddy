// @ts-check
'use strict';

const { refuseOverRate } = require('./rateLimit');
const { riderOf, withAdminSeen } = require('./riderLimits');
const { changeLimits, loadLimits, despiteUnreadableLimits } = require('./serviceLimits');
const { isAdmin } = require('./userProfile');
const { MAX_STORED_BYTES_PER_USER, refuseOverQuota } = require('./userQuota');

/** @typedef {{ limitBytes: number, uploads: 'full' | 'small' }} Allowance */

/** @type {Allowance} What everybody had before there was a space limit. */
const FULL_ALLOWANCE = Object.freeze({ limitBytes: MAX_STORED_BYTES_PER_USER, uploads: 'full' });

/** @param {import('./riderLimits').Limits} limits @param {string} userId @returns {Allowance} */
function allowanceWithin(limits, userId) {
  // Until an admin has been seen, nobody could give the operator their own space back.
  if (!limits.adminSeen || riderOf(limits, userId)?.moreSpace) return FULL_ALLOWANCE;
  return { limitBytes: limits.spaceLimitBytes, uploads: 'small' };
}

/**
 * The space and upload allowance of one rider; the full one while the limits cannot be read.
 *
 * @param {{ userId: string, profile: any, usersContainer: () => any, now: () => Date }} rider
 *   `profile` is their document
 */
async function loadAllowance({ userId, profile, usersContainer, now }) {
  if (isAdmin(profile)) return FULL_ALLOWANCE;
  return despiteUnreadableLimits(
    async () => allowanceWithin(await loadLimits({ usersContainer, now }), userId),
    FULL_ALLOWANCE,
  );
}

/** From here on the space limit counts. @param {{ usersContainer: () => any, now: () => Date }} store */
const noteAdminSeen = (store) =>
  despiteUnreadableLimits(() => changeLimits(store, withAdminSeen), undefined);

/**
 * The rider's space, then their upload allowance, which counts deleted files too.
 *
 * @param {{ userId: string, profile: any, adding: { tours: number, bytes: number },
 *   usersContainer: () => any, toursContainer: () => any, now: () => Date,
 *   byteLimiters: Record<Allowance['uploads'], Parameters<typeof refuseOverRate>[0]> }} upload
 * @returns {Promise<object | null>} the response to send, or null to carry on
 */
async function refuseUpload({
  userId,
  profile,
  adding,
  usersContainer,
  toursContainer,
  byteLimiters,
  now,
}) {
  const { limitBytes, uploads } = await loadAllowance({ userId, profile, usersContainer, now });
  const overQuota = await refuseOverQuota({ userId, toursContainer, adding, limitBytes });
  return (
    overQuota ?? refuseOverRate(byteLimiters[uploads], { userId, now: now(), cost: adding.bytes })
  );
}

module.exports = { loadAllowance, noteAdminSeen, refuseUpload };
