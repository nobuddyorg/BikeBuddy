// All files of a look back in a ZIP file: the GPX of each ride and its photos.
import { riddenParts } from '../lib/lookBack.js';
import { filesOf, inParts, zipFileName } from '../lib/takeAlongFiles.js';
import { checksumOf, zipFile } from '../lib/zipFile.js';
import * as i18n from './i18n.js';
import { readRides } from './lookBackData.js';
import { openMakeDialog } from './makeDialog.js';
import { rideOf } from './rideFiles.js';
import { saveFile } from './saveFile.js';

/** @typedef {import('../lib/lookBack.js').LookBack} LookBack */

const t = i18n.t;

// Some phones give up on larger ones.
const MOST_BYTES = 300 * 1024 ** 2;

/** One after the other: only the numbers of a file are kept, its bytes stay where the browser has them. */
async function entriesOf({ files, signal }) {
  const entries = [];
  for (const { source, blob } of files) {
    signal.throwIfAborted();
    entries.push({
      name: source.name,
      changedAt: new Date(source.changedAt),
      checksum: checksumOf(new Uint8Array(await blob.arrayBuffer())),
      content: blob,
      size: blob.size,
    });
  }
  return entries;
}

const tourIdsOf = (lookBack) => riddenParts(lookBack).flatMap(({ tourIds }) => tourIds);

/** @param {import('./makeDialog.js').Making} making @param {LookBack} lookBack */
async function makeZip({ signal, load }, lookBack) {
  const ids = tourIdsOf(lookBack);
  const unread = await readRides(ids);
  const rides = ids.map(rideOf).filter((ride) => ride && !unread.includes(ride.id));
  const sources = filesOf(lookBack, { rides, photoFolder: t('takeAlong.photoFolder') });
  const { files, missing: failed } = await load(sources);
  if (files.length === 0) return { problem: t('takeAlong.failed') };
  const unreadNames = unread.map((id) => rideOf(id)?.name).filter(Boolean);
  const missing = [...unreadNames, ...failed.map(({ name }) => name)];

  const parts = inParts(await entriesOf({ files, signal }), MOST_BYTES);
  const count = parts.length;
  const save = (entries, index) => {
    const name = zipFileName(lookBack.name, { number: index + 1, count });
    saveFile(new File(zipFile(entries), name, { type: 'application/zip' }));
  };
  if (count === 1) {
    save(parts[0], 0);
    return { status: t('takeAlong.done'), missing };
  }
  return {
    status: t('takeAlong.parts', { count }),
    missing,
    // A browser takes only one download for each tap.
    files: parts.map((entries, index) => ({
      label: t('takeAlong.nextPart', { number: index + 1, count }),
      handOver: () => save(entries, index),
    })),
  };
}

/** Before a ride is read in full, the list knows how many there are. */
const photoCountOf = (ride) =>
  ride.detailLoaded ? ride.images.length : (ride.photoCount ?? ride.images?.length ?? 0);

/** @param {LookBack} lookBack */
export function take(lookBack) {
  const rides = tourIdsOf(lookBack).map(rideOf).filter(Boolean);
  const count = rides.reduce((sum, ride) => sum + photoCountOf(ride), 0);
  openMakeDialog({
    title: t('takeAlong.zip'),
    text: t('takeAlong.zipHint'),
    content: [t('takeAlong.gpxFiles', { count: rides.length }), t('takeAlong.photos', { count })],
    action: t('takeAlong.make'),
    homeInFiles: true,
    make: (making) => makeZip(making, lookBack),
  });
}
