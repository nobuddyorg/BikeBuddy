// What an open collection adds to a held document (heldDocuments.js): its tours, photos and rides.
import { applyOperations, collectionBody, collectionRides } from '../lib/collections.js';
import { highlightsOf, photoKey, picturesByPhoto, toursOnScreen } from '../lib/collectionView.js';
import { tourKey } from '../lib/tours.js';
import { state } from './state.js';
import { TOURS_LOADED, whenAnnounced } from './events.js';
import { pendingKeys } from './undoableAction.js';
import { keptCollections } from './collectionKept.js';
import { removeSummary, showSummary } from './collectionSummaries.js';
import { createHolder, isBeingDeleted } from './heldDocuments.js';

const listeners = [];
const reportChange = (collectionId) => listeners.forEach((listener) => listener(collectionId));

/** @param {(collectionId: string) => void} listener hears each change of a collection and of its saving */
export const whenCollectionChanges = (listener) => listeners.push(listener);

// A tour in its Undo window is gone for the rider, though the API still answers it.
function unlistedIds(tours) {
  const pending = pendingKeys();
  return tours
    .map(({ id }) => id)
    .filter((id) => !pending.has(tourKey(id)) && !state.tours.some((tour) => tour.id === id));
}

const answeredParts = ({ tours, highlights }) => ({
  tours,
  unlistedIds: unlistedIds(tours),
  highlights,
  pictures: picturesByPhoto(
    [highlights.chosen, highlights.suggested, highlights.cover ?? []].flat(),
  ),
});

function publish({ id, queue, pictures, updatedAt }) {
  if (!isBeingDeleted(id)) {
    const { kind, name, tourIds, cover } = queue.status().document;
    const coverUrl = cover && pictures.get(photoKey(cover))?.thumbUrl;
    const tourCount = tourIds.length;
    showSummary({ id, kind, name, tourCount, tourIds, updatedAt, ...(coverUrl && { coverUrl }) });
  }
  reportChange(id);
}

const holder = createHolder({
  kept: keptCollections,
  bodyOf: collectionBody,
  applyOperations,
  partsOf: answeredParts,
  learn: () => {},
  publish,
  dropped(collectionId) {
    removeSummary(collectionId);
    reportChange(collectionId);
  },
  // Its tours and photos may be others by now, and the answer is without what is gone.
  isCurrent: () => false,
});

export const heldCollection = holder.held;
export const holdCollection = holder.hold;
export const changeCollection = holder.change;
export const dropCollection = holder.drop;

/** Links of photos that the collection's answer did not hold. */
export function learnPictures(entry, pictures) {
  entry.pictures = picturesByPhoto([...entry.pictures.values(), ...pictures]);
}

/** What the screens show of a collection, with every change, saved or not. */
export function viewOf(entry) {
  const { document: collection } = entry.queue.status();
  const known = toursOnScreen({
    answered: entry.tours,
    listed: state.tours,
    unlistedIds: entry.unlistedIds,
  });
  const rides = collectionRides({ collection, tours: known });
  const tours = rides.map(({ tour }) => tour);
  const { highlights: answered, pictures } = entry;
  return {
    collection,
    rides,
    tours,
    highlights: highlightsOf({ answered, collection, tours, pictures }),
  };
}

// Opened from a link before the list was there, every tour counted as unlisted.
whenAnnounced(TOURS_LOADED, () => {
  state.collections.forEach(({ id }) => {
    const entry = heldCollection(id);
    if (entry) entry.unlistedIds = unlistedIds(entry.tours);
  });
});
