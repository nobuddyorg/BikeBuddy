// The rides of a look back in full: figures, photos with their links, and where the GPX file is.
import { runWithConcurrency } from '../lib/concurrency.js';
import { state } from './state.js';
import { ensureDetail } from './tourData.js';

const AT_ONCE = 4;

/**
 * Reads these rides, few at a time; one that is there already is read again only once its links run out.
 *
 * @param {string[]} tourIds
 * @returns {Promise<string[]>} the ids of those that could not be read
 */
export async function readRides(tourIds) {
  const outcomes = await runWithConcurrency({
    items: state.tours.filter(({ id }) => tourIds.includes(id)),
    limit: AT_ONCE,
    worker: ensureDetail,
  });
  return outcomes.filter(({ value }) => !value).map(({ item }) => item.id);
}
