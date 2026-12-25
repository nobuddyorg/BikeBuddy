// @ts-check
'use strict';

const db = require('./db');
const { ERROR_KEYS, error } = require('./http');

// Per rider (#549): far above a personal ride log, far below what a script could run up.
const MAX_TOURS_PER_USER = 1000;
const MAX_STORED_BYTES_PER_USER = 5 * 1024 ** 3;

// Only sizes, no id, name, date or place: the admin page adds up other riders' rides with it.
const USAGE_QUERY =
  'SELECT c.gpxBytes, ARRAY(SELECT VALUE i.bytes FROM i IN c.images) AS imageBytes ' +
  'FROM c WHERE c.userId = @userId';

// Sizes written before #549 count as nothing until scripts/backfillStoredBytes.js fills them in.
/** @param {unknown} value */
const sizeOf = (value) => (typeof value === 'number' ? value : 0);
/** @param {{ gpxBytes?: unknown, imageBytes?: unknown[] }} tour */
const storedBytesOf = ({ gpxBytes, imageBytes }) =>
  [gpxBytes, imageBytes]
    .flat()
    .map(sizeOf)
    .reduce((sum, bytes) => sum + bytes, 0);

/**
 * What a rider stores, summed from the sizes on each tour and photo entry: a delete frees its
 * bytes with the entry, so nothing can drift.
 *
 * @param {{ gpxBytes?: unknown, imageBytes?: unknown[] }[]} tours
 */
const usageOf = (tours) => ({
  tourCount: tours.length,
  storedBytes: tours.map(storedBytesOf).reduce((sum, bytes) => sum + bytes, 0),
});

/** @param {{ userId: string, toursContainer: () => any }} rider */
const readUsage = async ({ userId, toursContainer }) =>
  usageOf(await db.queryUserItems(toursContainer(), { userId, query: USAGE_QUERY }));

/**
 * @param {{ tourCount: number, storedBytes: number }} usage
 * @param {{ adding: { tours: number, bytes: number }, limitBytes: number }} upload
 * @returns {string} the error key refusing the addition, or '' when it fits
 */
function quotaRefusal(usage, { adding, limitBytes }) {
  if (usage.tourCount + adding.tours > MAX_TOURS_PER_USER) return ERROR_KEYS.tourLimit;
  if (usage.storedBytes + adding.bytes > limitBytes) return ERROR_KEYS.storageLimit;
  return '';
}

/**
 * Concurrent uploads each see the usage before the others, so a burst can pass the caps by a few;
 * the upload rate limit bounds by how much.
 *
 * @param {{ userId: string, toursContainer: () => any, adding: { tours: number, bytes: number },
 *   limitBytes: number }} request
 * @returns {Promise<object | null>} the response to send, or null to carry on
 */
async function refuseOverQuota({ userId, toursContainer, adding, limitBytes }) {
  const usage = await readUsage({ userId, toursContainer });
  const refusal = quotaRefusal(usage, { adding, limitBytes });
  return refusal ? error(400, refusal) : null;
}

module.exports = {
  MAX_TOURS_PER_USER,
  MAX_STORED_BYTES_PER_USER,
  usageOf,
  readUsage,
  quotaRefusal,
  refuseOverQuota,
};
