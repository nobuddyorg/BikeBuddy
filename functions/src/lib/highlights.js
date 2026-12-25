// @ts-check
'use strict';

const { hopBetween } = require('./routeGeometry');

const SUGGESTED_HIGHLIGHTS = 24;
const MIN_METERS_APART = 2000;
const MIN_MINUTES_APART = 20;
// `look` has 64 bits; near duplicates differ in fewer than these.
const MIN_LOOK_BITS_APART = 10;
const MIN_COVER_WIDTH = 1200;
const MS_PER_MINUTE = 60 * 1000;

/**
 * What an upload may have found out about a photo; any of it can be missing.
 *
 * @typedef {{ id: string, lat?: number, lon?: number, takenAt?: string, width?: number,
 *   height?: number, sharpness?: number, look?: string }} TourImage
 * @typedef {{ id: string, images?: TourImage[] }} TourWithImages
 * @typedef {{ tourId: string, imageId: string }} PictureReference
 * @typedef {TourImage & PictureReference} Picture
 */

const referenceOf = (/** @type {Picture} */ { tourId, imageId }) => ({ tourId, imageId });

/** @param {TourWithImages[]} tours @returns {Picture[]} */
const picturesOf = (tours) =>
  tours.flatMap(({ id: tourId, images = [] }) =>
    images.map((image) => ({ ...image, tourId, imageId: image.id })),
  );

/** The pictures of `references`, in their order; one of a deleted tour or photo is left out. */
const referencedPictures = (
  /** @type {Picture[]} */ pictures,
  /** @type {PictureReference[]} */ references,
) =>
  references.flatMap(({ tourId, imageId }) =>
    pictures.filter((picture) => picture.tourId === tourId && picture.imageId === imageId),
  );

const sharpnessOf = ({ sharpness = -1 }) => sharpness;
const sharpestFirst = (/** @type {Picture[]} */ pictures) =>
  pictures.toSorted((left, right) => sharpnessOf(right) - sharpnessOf(left));

/** @param {Picture} one @param {Picture} other */
function looksAlike(one, other) {
  if (!one.look || !other.look) return false;
  const differing = BigInt(`0x${one.look}`) ^ BigInt(`0x${other.look}`);
  return differing.toString(2).replaceAll('0', '').length < MIN_LOOK_BITS_APART;
}

// An unknown place or time gives NaN, which is below no limit: it counts as far enough away.
const metersApart = (one, other) => hopBetween([one.lat, one.lon], [other.lat, other.lon]).meters;
const minutesApart = (one, other) =>
  Math.abs(Date.parse(`${one.takenAt}Z`) - Date.parse(`${other.takenAt}Z`)) / MS_PER_MINUTE;

/** @param {Picture} one @param {Picture} other */
const areTooClose = (one, other) =>
  metersApart(one, other) < MIN_METERS_APART ||
  minutesApart(one, other) < MIN_MINUTES_APART ||
  looksAlike(one, other);

/**
 * One round: the best picture of each tour not yet `served` that clashes with none before it.
 *
 * @param {{ pool: Picture[], taken: Picture[], served: Set<string>, most: number,
 *   clashes: (one: Picture, other: Picture) => boolean }} round
 * @returns {{ pool: Picture[], taken: Picture[] }} without what clashed, which it always will
 */
function playRound({ pool, taken, served, most, clashes }) {
  const nowTaken = [...taken];
  const nowServed = new Set(served);
  const nowPool = pool.filter((picture) => {
    if (nowTaken.length >= most || nowServed.has(picture.tourId)) return true;
    if (nowTaken.some((other) => clashes(picture, other))) return false;
    nowTaken.push(picture);
    nowServed.add(picture.tourId);
    return false;
  });
  return { pool: nowPool, taken: nowTaken };
}

/**
 * Pictures to offer beside the chosen ones, `most` with them: first one of each tour that has
 * none, however close, then round by round the next best, spread over place and time.
 *
 * @param {{ tours: TourWithImages[], chosen: PictureReference[], dismissed: string[],
 *   most?: number }} collection `dismissed` holds image ids
 * @returns {PictureReference[]}
 */
function suggestHighlights({ tours, chosen, dismissed, most = SUGGESTED_HIGHLIGHTS }) {
  const pictures = picturesOf(tours);
  const chosenPictures = referencedPictures(pictures, chosen);
  const excluded = new Set([...dismissed, ...chosenPictures.map(({ imageId }) => imageId)]);
  let state = playRound({
    pool: sharpestFirst(pictures.filter(({ imageId }) => !excluded.has(imageId))),
    taken: chosenPictures,
    served: new Set(chosenPictures.map(({ tourId }) => tourId)),
    most,
    clashes: looksAlike,
  });
  while (state.pool.length > 0 && state.taken.length < most) {
    state = playRound({ ...state, served: new Set(), most, clashes: areTooClose });
  }
  return state.taken.slice(chosenPictures.length).map(referenceOf);
}

/**
 * The picture that stands for the whole collection: none only where it has no highlight either.
 *
 * @param {{ tours: TourWithImages[], cover?: Partial<PictureReference>,
 *   highlights: PictureReference[] }} collection `cover` as the rider chose it, if they did, and
 *   `highlights` the chosen and the suggested ones
 * @returns {PictureReference | undefined}
 */
function coverOf({ tours, cover = {}, highlights }) {
  const pictures = picturesOf(tours);
  const highlighted = referencedPictures(pictures, highlights);
  const wide = highlighted.filter(
    ({ width = 0, height = 0 }) => width >= MIN_COVER_WIDTH && width > height,
  );
  const best =
    pictures.find(({ tourId, imageId }) => tourId === cover.tourId && imageId === cover.imageId) ??
    sharpestFirst(wide)[0] ??
    highlighted[0];
  return best && referenceOf(best);
}

module.exports = { suggestHighlights, coverOf };
