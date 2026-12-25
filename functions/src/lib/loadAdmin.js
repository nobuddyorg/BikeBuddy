// @ts-check
'use strict';

const db = require('./db');
const { ERROR_KEYS, unauthorized, error } = require('./http');
const { isAdmin } = require('./userProfile');

/** Read afresh each time, never kept: a role taken away counts from the next request on. */
const isStoredAdmin = async (/** @type {any} */ container, /** @type {string} */ userId) =>
  isAdmin(await db.readItem(container, { id: userId, partitionKey: userId }));

/**
 * 401 without a caller, 403 unless the caller's own document in the database says admin.
 *
 * @returns {Promise<{ response: object } | { user: { userId: string } }>}
 */
async function loadAdmin(request, { authenticate, usersContainer }) {
  const user = await authenticate(request);
  if (!user) return { response: unauthorized() };
  const admin = await isStoredAdmin(usersContainer(), user.userId);
  return admin ? { user } : { response: error(403, ERROR_KEYS.notAdmin) };
}

module.exports = { isStoredAdmin, loadAdmin };
