// @ts-check

import { defaultTourName } from './files.js';

/** @typedef {import('./gpxText.js').Track} Track */
/** @typedef {{ fileName: string, tracks: Track[] }} TrackFile */

const byName = new Intl.Collator('en', { numeric: true });

const startOf = (/** @type {TrackFile} */ { tracks: [{ times }] }) => times[0];

/** A recording goes by the clock, a planned one by its number: "Day 2" before "Day 10". @param {TrackFile[]} files */
export function inRidingOrder(files) {
  const isRecorded = files.every((file) => startOf(file) !== undefined);
  return files.toSorted((one, other) =>
    isRecorded ? startOf(one) - startOf(other) : byName.compare(one.fileName, other.fileName),
  );
}

/** The lines of all files, each with a name, that of its file if it has none. @param {TrackFile[]} files @returns {Track[]} */
export const namedTracks = (files) =>
  files.flatMap(({ fileName, tracks }) =>
    tracks.map((track) => ({ ...track, name: track.name || defaultTourName(fileName) })),
  );

/** The name a single file gives its trip, '' for several. @param {(TrackFile & { name: string })[]} files */
export function nameOfFiles(files) {
  if (files.length !== 1) return '';
  const [{ name, fileName, tracks }] = files;
  const [track, ...others] = tracks;
  return name || (others.length === 0 && track.name) || defaultTourName(fileName);
}
