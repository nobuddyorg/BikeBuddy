// The heights of recorded rides, which only their GPX files have: read once for as long as the page lives.
import { readGpx } from '../lib/gpxText.js';
import { heightsOfTracks } from '../lib/joinedProfile.js';
import { readRides } from './lookBackData.js';
import { fetchFile, readInTurn } from './rideFiles.js';

/** A recording never changes. @type {Map<string, import('../lib/joinedProfile.js').Height[]>} */
const known = new Map();

/** Whatever is open by then, what was read is kept. */
const NEVER_ABORTED = new AbortController().signal;

/** @param {string} tourId @returns {import('../lib/joinedProfile.js').Height[] | undefined} none where the recording has none, nothing until it is read */
export const heightsOf = (tourId) => known.get(tourId);

async function readHeights({ tourId }) {
  const file = await fetchFile({ tourId }, NEVER_ABORTED);
  const gpx = readGpx(await file.text());
  known.set(tourId, 'refused' in gpx ? [] : heightsOfTracks(gpx.tracks));
}

/**
 * Reads what is not known yet, few files at a time.
 *
 * @param {string[]} tourIds
 * @returns {Promise<string[]>} the ids of those that could not be read
 */
export async function askForHeights(tourIds) {
  const wanted = tourIds.filter((tourId) => !known.has(tourId));
  await readRides(wanted);
  const failed = await readInTurn({
    sources: wanted.map((tourId) => ({ tourId })),
    signal: NEVER_ABORTED,
    read: readHeights,
  });
  return failed.map(({ tourId }) => tourId);
}
