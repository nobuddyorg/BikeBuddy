// @ts-check

import { lineColour } from './lineColours.js';

/** @typedef {import('./collections.js').Collection} Collection */
/** @typedef {import('./collections.js').Tour} Tour */
/** @typedef {{ id: string, name: string, distanceKm?: number, durationSeconds?: number, outline?: [number, number][] }} Plan */
/** @typedef {{ tourIds: string[], planIds: string[], itemOrder?: string[] }} Held what a collection holds: ids of rides and of planned routes */

/** The API refuses more, rides and planned routes together. */
export const MAX_COLLECTION_ITEMS = 200;

/** @param {string[]} ids @param {string[]} added */
export const withIds = (ids, added) => [...new Set([...ids, ...added])];

/**
 * All a collection holds in the rider's own order; what the order does not name goes last.
 *
 * @param {Held} collection
 * @returns {string[]}
 */
export function itemIdsOf({ tourIds, planIds, itemOrder = tourIds }) {
  const held = [...tourIds, ...planIds];
  return withIds(
    itemOrder.filter((id) => held.includes(id)),
    held,
  );
}

/**
 * The collection in this order. The rides on their own follow it too, for whatever knows only them.
 *
 * @template {Held} C
 * @param {C} collection
 * @param {string[]} itemOrder ids of all it holds
 * @returns {C}
 */
export const inOrder = (collection, itemOrder) => ({
  ...collection,
  itemOrder,
  tourIds: itemOrder.filter((id) => collection.tourIds.includes(id)),
  planIds: itemOrder.filter((id) => collection.planIds.includes(id)),
});

/** @template {Held} C @param {C} collection @param {{ tourIds?: string[], planIds?: string[] }} added @returns {C} */
export function withItems(collection, { tourIds = [], planIds = [] }) {
  const order = withIds(itemIdsOf(collection), [...tourIds, ...planIds]);
  return inOrder(
    {
      ...collection,
      tourIds: withIds(collection.tourIds, tourIds),
      planIds: withIds(collection.planIds, planIds),
    },
    order,
  );
}

/** @template {Held} C @param {C} collection @param {string[]} ids @returns {C} */
export const withoutItems = (collection, ids) =>
  inOrder(
    collection,
    itemIdsOf(collection).filter((id) => !ids.includes(id)),
  );

/**
 * The ride in the place of the planned route it was; one that is in the collection already moves there.
 *
 * @template {Held} C
 * @param {C} collection
 * @param {{ planId: string, tourId: string }} pair
 * @returns {C}
 */
export function withPlanRidden(collection, { planId, tourId }) {
  const order = itemIdsOf(collection)
    .filter((id) => id !== tourId)
    .map((id) => (id === planId ? tourId : id));
  return inOrder({ ...collection, tourIds: withIds(collection.tourIds, [tourId]) }, order);
}

/** @param {{ name: string }} one @param {{ name: string }} other */
const byName = (one, other) => one.name.localeCompare(other.name);

/**
 * What a collection holds as it is shown: by date the rides as they were ridden, then the planned routes
 * by name; or in the rider's own order. What is deleted is left out, and leaves no gap in the numbers.
 *
 * @template {Tour} T
 * @template {Plan} P
 * @param {{ collection: Collection, tours: T[], plans: P[] }} held
 * @returns {{ id: string, name: string, number: number, colour: string, dashed: boolean, tour?: T,
 *   plan?: P }[]} each with either its `tour` or its `plan`
 */
export function collectionItems({ collection, tours, plans }) {
  const ofTours = tours
    .filter(({ id }) => collection.tourIds.includes(id))
    .sort((one, other) => one.createdAt.localeCompare(other.createdAt))
    .map((tour) => ({ id: tour.id, name: tour.name, tour }));
  const ofPlans = plans
    .filter(({ id }) => collection.planIds.includes(id))
    .sort(byName)
    .map((plan) => ({ id: plan.id, name: plan.name, plan }));
  const items = [...ofTours, ...ofPlans];
  if (collection.order === 'own') {
    const order = itemIdsOf(collection);
    items.sort((one, other) => order.indexOf(one.id) - order.indexOf(other.id));
  }
  return items.map((item, index) => ({
    ...item,
    number: index + 1,
    ...lineColour(index),
  }));
}

/** A planned route as the pictures to share take a ride. @param {Plan} plan */
export const outlinedPlan = ({ id, name, distanceKm, outline }) => ({
  id,
  name,
  distance: distanceKm,
  heatmapData: outline,
});

/**
 * What `ridden` and `lengthOf` (ridden.js) count of such items.
 *
 * @param {{ tour?: { distance?: number | null }, plan?: { distanceKm?: number } }[]} items
 */
export const countedItems = (items) =>
  items.map(({ tour, plan }) => ({
    isRidden: tour !== undefined,
    km: tour?.distance ?? plan?.distanceKm,
  }));
