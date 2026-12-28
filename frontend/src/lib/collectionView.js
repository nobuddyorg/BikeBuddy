// @ts-check

/** @typedef {import('./collections.js').Collection} Collection */
/** @typedef {import('./collections.js').Photo} Photo */
/** @typedef {import('./collections.js').Tour} Tour */
/** @typedef {Photo & { url: string, thumbUrl: string }} Picture a photo with its signed links */
/** @typedef {{ chosen: Picture[], suggested: Picture[], cover?: Picture }} Highlights */
/** @typedef {Tour & { images: { id: string }[] }} RideTour */
/** @typedef {Tour & { images?: { id: string }[], detailLoaded?: boolean }} ListedTour */

/** Names a photo among those of all tours. @param {Photo} photo */
export const photoKey = ({ tourId, imageId }) => `${tourId}/${imageId}`;

/** Each once, though it may be the cover and in a part as well. @template {Photo} P @param {P[]} photos @returns {P[]} */
export const uniquePhotos = (photos) => [
  ...new Map(photos.map((photo) => [photoKey(photo), photo])).values(),
];

/**
 * The rider's own picture as a photo of no ride; undefined without one.
 *
 * @param {string} id of the collection or trip @param {{ id: string, url: string, thumbUrl: string }} [ownCover] as the API answers it
 * @returns {Picture | undefined}
 */
export const ownCoverPicture = (id, ownCover) =>
  ownCover && {
    tourId: id,
    imageId: ownCover.id,
    url: ownCover.url,
    thumbUrl: ownCover.thumbUrl,
  };

/** The pictures by photo, a later link for the same one in place of an earlier. @param {Picture[]} pictures */
export const picturesByPhoto = (pictures) =>
  new Map(pictures.map((picture) => [photoKey(picture), picture]));

/**
 * The tours a collection can show: as its answer has them, but named and dated as in the rider's list,
 * and without one that has left that list since.
 *
 * @param {{ answered: RideTour[], listed: ListedTour[], unlistedIds: string[] }} tours `unlistedIds`:
 *   not in the list when the answer came, so nothing says that they are gone
 * @returns {RideTour[]}
 */
export function toursOnScreen({ answered, listed, unlistedIds }) {
  const answeredById = new Map(answered.map((tour) => [tour.id, tour]));
  const known = listed.map((tour) => {
    const answer = answeredById.get(tour.id);
    // Before its detail is loaded, the list knows only the photos with a place.
    const images = (tour.detailLoaded ? undefined : answer?.images) ?? tour.images ?? [];
    return { ...tour, ...answer, name: tour.name, createdAt: tour.createdAt, images };
  });
  return [...known, ...answered.filter(({ id }) => unlistedIds.includes(id))];
}

/**
 * The planned routes a collection may hold, as the list has them now; one the list has not is deleted.
 *
 * @template {{ id: string }} P
 * @param {{ answered: P[], listed: P[], isListed: boolean }} known `answered` have the outline of their
 *   route; `isListed` is false until the list is there
 * @returns {P[]}
 */
export function plansOnScreen({ answered, listed, isListed }) {
  if (!isListed) return answered;
  return listed.map((plan) => ({ ...answered.find(({ id }) => id === plan.id), ...plan }));
}

/**
 * The highlights with every change since the answer: a photo that lost its star is suggested first.
 *
 * @param {{ answered: Highlights, collection: Collection, tours: RideTour[],
 *   pictures: Map<string, Picture>, ownCover?: Picture }} held `tours`: those of the collection
 * @returns {Highlights}
 */
export function highlightsOf({ answered, collection, tours, pictures, ownCover }) {
  const existing = new Set(
    tours.flatMap(({ id: tourId, images }) =>
      images.map(({ id: imageId }) => photoKey({ tourId, imageId })),
    ),
  );
  const pictureOf = (/** @type {Photo} */ photo) =>
    (existing.has(photoKey(photo)) && pictures.get(photoKey(photo))) || [];
  const chosen = collection.highlights.flatMap(pictureOf);
  const starred = new Set(chosen.map(photoKey));
  const isWanted = (/** @type {Picture} */ { imageId }) =>
    !collection.dismissedImages.includes(imageId);
  const suggested = [...answered.chosen, ...answered.suggested]
    .flatMap(pictureOf)
    .filter((picture) => isWanted(picture) && !starred.has(photoKey(picture)));
  // The rider's own picture or choice, else among the stars, else among the suggestions, where the API knows the sharpest.
  const own = collection.cover ? [collection.cover].flatMap(pictureOf).filter(isWanted) : [];
  const offered = chosen.length > 0 ? chosen : suggested;
  const sharpest = offered.filter(
    (photo) => answered.cover && photoKey(photo) === photoKey(answered.cover),
  );
  const [cover] = [ownCover ?? [], own, sharpest, offered].flat();
  return { chosen, suggested, ...(cover && { cover }) };
}

/**
 * The photos for the panel: all with a star, filled up with suggestions. In the order of the rides,
 * so that a star moves none of them.
 *
 * @param {{ highlights: Highlights, tours: RideTour[], atLeast: number }} choice
 * @returns {(Picture & { isChosen: boolean })[]}
 */
export function panelPhotos({ highlights: { chosen, suggested }, tours, atLeast }) {
  const room = Math.max(0, atLeast - chosen.length);
  const shown = picturesByPhoto([...chosen, ...suggested.slice(0, room)]);
  const starred = new Set(chosen.map(photoKey));
  return tours.flatMap(({ id: tourId, images }) =>
    images.flatMap(({ id: imageId }) => {
      const key = photoKey({ tourId, imageId });
      const picture = shown.get(key);
      return picture ? { ...picture, isChosen: starred.has(key) } : [];
    }),
  );
}

// In a group of its own, so that split keeps the numbers: every second run is one.
const NUMBERS = /(\d(?:[\d.,'’\u00a0\u202f]*\d)?)/;

/**
 * A figure in runs, so that its numbers can stand out: "9 tours", "62 h 10 min".
 *
 * @param {string} text
 */
export const figureRuns = (text) =>
  text
    .split(NUMBERS)
    .map((run, index) => ({ text: run, isNumber: index % 2 === 1 }))
    .filter((run) => run.text !== '');
