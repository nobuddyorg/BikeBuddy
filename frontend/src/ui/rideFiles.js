// The photos and the GPX files of rides, behind links that run out: read a few at a time, and those that fail
// once more with new links.
import { runWithConcurrency } from '../lib/concurrency.js';
import { markStale } from '../lib/sasCache.js';
import { readRides } from './lookBackData.js';
import { state } from './state.js';

/** @typedef {import('../lib/lookBack.js').Photo} Photo */
/** @typedef {{ tourId: string, imageId?: string }} Source a photo, or else the GPX file of the ride */

const AT_ONCE = 4;
// A network that goes may leave a request without any answer.
const ANSWER_LIMIT_MS = 60_000;

/** @param {string} tourId */
export const rideOf = (tourId) => state.tours.find(({ id }) => id === tourId);

/** @param {{ tourId: string }[]} sources */
export const tourIdsOf = (sources) => [...new Set(sources.map(({ tourId }) => tourId))];

/** With the links its ride has by now. @param {Photo} photo */
export function withNewestLinks(photo) {
  const { images = [] } = rideOf(photo.tourId) ?? {};
  const { url, thumbUrl } = images.find(({ id }) => id === photo.imageId) ?? {};
  return url ? { ...photo, url, thumbUrl } : photo;
}

/** Asks for the rides of these anew. @param {Source[]} sources */
export async function renewLinks(sources) {
  const tourIds = tourIdsOf(sources);
  tourIds.map(rideOf).filter(Boolean).forEach(markStale);
  await readRides(tourIds);
}

/**
 * Once `signal` is aborted nothing more is read, and what this resolves with says nothing.
 *
 * @template {Source} S
 * @param {{ sources: S[], signal: AbortSignal, read: (source: S) => Promise<void> }} wanted `read` rejects if
 *   that fails
 * @returns {Promise<S[]>} those that could not be read
 */
export async function readInTurn({ sources, signal, read }) {
  const readAll = async (asked) => {
    const outcomes = await runWithConcurrency({
      items: asked,
      limit: AT_ONCE,
      worker: async (source) => {
        if (!signal.aborted) await read(source);
      },
    });
    return outcomes.filter(({ status }) => status === 'rejected').map(({ item }) => item);
  };
  const failed = await readAll(sources);
  if (failed.length === 0 || signal.aborted) return failed;
  await renewLinks(failed);
  return readAll(failed);
}

/** Of a cover that is no photo of a ride, the link it came with. @param {Source} source */
const linkOf = (source) =>
  source.imageId ? withNewestLinks(source).url : rideOf(source.tourId)?.gpxFileUrl;

/** Of a ride that is read in full (readRides). @param {Source} source @param {AbortSignal} signal */
export async function fetchFile(source, signal) {
  const link = linkOf(source);
  if (!link) throw new Error('There is no link to the file');
  const response = await fetch(link, {
    // Kept from the gallery, the browser's copy lacks the header that lets a script read it.
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(ANSWER_LIMIT_MS)]),
  });
  if (!response.ok) throw new Error(`The file answered ${response.status}`);
  return response.blob();
}
