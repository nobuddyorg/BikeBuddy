// What an open collection adds to a held document (heldDocuments.js): its rides, planned routes and photos.
import { hasConditions } from '../lib/collectionRule.js';
import { applyOperations, collectionBody } from '../lib/collections.js';
import { collectionItems } from '../lib/collectionItems.js';
import {
  highlightsOf,
  ownCoverPicture,
  picturesByPhoto,
  plansOnScreen,
  toursOnScreen,
} from '../lib/collectionView.js';
import { planKey } from '../lib/plans.js';
import { tourKey } from '../lib/tours.js';
import { state } from './state.js';
import { TOURS_LOADED, whenAnnounced } from './events.js';
import { pendingKeys } from './undoableAction.js';
import { loadPlans } from './planData.js';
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

/** One that another device has made or changed since: only the list, read anew, tells it from a deleted one. */
function followPlans(plans) {
  const pending = pendingKeys();
  const isListed = ({ id, updatedAt }) =>
    pending.has(planKey(id)) ||
    state.plans.some((plan) => plan.id === id && plan.updatedAt >= updatedAt);
  if (state.plansLoaded && !plans.every(isListed)) loadPlans();
}

function answeredParts({ collection, tours, plans, highlights, ownCover }) {
  followPlans(plans);
  return {
    tours,
    plans,
    unlistedIds: unlistedIds(tours),
    ownCover: ownCoverPicture(collection.id, ownCover),
    highlights,
    pictures: picturesByPhoto(
      [highlights.chosen, highlights.suggested, highlights.cover ?? []].flat(),
    ),
  };
}

function publish(entry) {
  const { id, updatedAt } = entry;
  if (!isBeingDeleted(id)) {
    const { collection, highlights } = viewOf(entry);
    const { kind, name, tourIds, planIds, rule, archived } = collection;
    const coverUrl = highlights.cover?.thumbUrl;
    const held = { tourCount: tourIds.length, tourIds, planIds };
    showSummary({
      id,
      kind,
      name,
      ...held,
      updatedAt,
      ...(hasConditions(rule) && { rule }),
      ...(archived && { archived }),
      ...(coverUrl && { coverUrl }),
    });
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

/** The rider's own picture as the cover, once it was uploaded or taken away. @param {{ id: string, url: string, thumbUrl: string }} [answered] */
export function learnOwnCover(entry, answered) {
  entry.ownCover = ownCoverPicture(entry.id, answered);
  publish(entry);
}

/** What the screens show of a collection, with every change, saved or not: `rides` are the items with a tour. */
export function viewOf(entry) {
  const { document: collection } = entry.queue.status();
  const known = toursOnScreen({
    answered: entry.tours,
    listed: state.tours,
    unlistedIds: entry.unlistedIds,
  });
  const plans = plansOnScreen({
    answered: entry.plans,
    listed: state.plans,
    isListed: state.plansLoaded,
  });
  const items = collectionItems({ collection, tours: known, plans });
  // They keep the number and the line they have among all it holds.
  const rides = items.filter(({ tour }) => tour);
  const tours = rides.map(({ tour }) => tour);
  const { highlights: answered, pictures, ownCover } = entry;
  return {
    collection,
    items,
    rides,
    tours,
    highlights: highlightsOf({ answered, collection, tours, pictures, ownCover }),
  };
}

// Opened from a link before the list was there, every tour counted as unlisted.
whenAnnounced(TOURS_LOADED, () => {
  state.collections.forEach(({ id }) => {
    const entry = heldCollection(id);
    if (entry) entry.unlistedIds = unlistedIds(entry.tours);
  });
});
