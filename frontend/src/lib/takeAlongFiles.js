// @ts-check

import { fileBase } from './files.js';
import { cutText } from './format.js';
import { riddenParts } from './lookBack.js';

/** @typedef {import('./lookBack.js').LookBack} LookBack */
/** @typedef {{ id: string, name: string, createdAt: string, images: { id: string, takenAt?: string }[] }} Ride in full */
/** @typedef {{ name: string, changedAt: string, tourId: string, imageId?: string }} WantedFile `name` in the ZIP file; without `imageId` the GPX file of the ride */

const FALLBACK = 'bikebuddy';
// A file system takes 255 bytes, and a letter may need four.
const LONGEST_NAME = 60;

/** @param {string} name */
const baseOf = (name) =>
  fileBase({ name: cutText(name.normalize('NFC'), LONGEST_NAME), fallback: FALLBACK });

/** @param {number} number @param {number} most the highest there is: "07" sorts before "12" */
const padded = (number, most) => String(number).padStart(Math.max(2, String(most).length), '0');

/** "03", or "03b" for the second of several on a day. @param {LookBack} lookBack */
function labelsOf(lookBack) {
  const highest = Math.max(...lookBack.parts.map(({ number }) => number));
  return new Map(
    riddenParts(lookBack).flatMap(({ number, tourIds }) =>
      tourIds.map((tourId, index) => {
        const letter = tourIds.length > 1 ? String.fromCodePoint(97 + index) : '';
        return [tourId, padded(number, highest) + letter];
      }),
    ),
  );
}

/**
 * All that was ridden: each GPX file, and in a folder each photo as it is stored, which is a JPEG.
 *
 * @param {LookBack} lookBack
 * @param {{ rides: Ride[], photoFolder: string }} content a ride that is not among them is left out
 * @returns {WantedFile[]}
 */
export function filesOf(lookBack, { rides, photoFolder }) {
  const byId = new Map(rides.map((ride) => [ride.id, ride]));
  return [...labelsOf(lookBack)].flatMap(([tourId, label]) => {
    const ride = byId.get(tourId);
    if (!ride) return [];
    const base = `${label}_${baseOf(ride.name)}`;
    const photos = ride.images.map(({ id: imageId, takenAt }, index) => ({
      name: `${photoFolder}/${base}_${padded(index + 1, ride.images.length)}.jpg`,
      changedAt: takenAt ?? ride.createdAt,
      tourId,
      imageId,
    }));
    return [{ name: `${base}.gpx`, changedAt: ride.createdAt, tourId }, ...photos];
  });
}

/**
 * In the order they have, as few parts as hold them; a file above the limit is a part of its own.
 *
 * @template {{ size: number }} F
 * @param {F[]} files @param {number} mostBytes
 */
export function inParts(files, mostBytes) {
  /** @type {F[][]} */
  const parts = [];
  let room = -1;
  for (const file of files) {
    if (file.size > room) {
      parts.push([]);
      room = mostBytes;
    }
    parts[parts.length - 1].push(file);
    room -= file.size;
  }
  return parts;
}

/** "Vosges_in_June.zip", in parts "Vosges_in_June_2.zip". @param {string} name @param {{ number: number, count: number }} part */
export function zipFileName(name, { number, count }) {
  const ending = count > 1 ? `_${number}.zip` : '.zip';
  return baseOf(name) + ending;
}

/** @param {string} name */
export const pageFileName = (name) => `${baseOf(name)}.html`;
