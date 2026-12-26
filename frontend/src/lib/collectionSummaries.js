// @ts-check

/**
 * @typedef {{ id: string, name: string, tourIds: string[], planIds?: string[], coverUrl?: string, updatedAt: string }} Summary
 */

/** @typedef {{ tourIds: string[], planIds?: string[] }} Held ids of rides and of planned routes */

/** @param {Held} held */
export const idsHeldIn = ({ tourIds, planIds = [] }) => [...tourIds, ...planIds];

/**
 * How many of these rides and planned routes a collection holds, for a tick, a dash or neither.
 *
 * @param {Held} collection
 * @param {Held} chosen
 * @returns {'all' | 'some' | 'none'}
 */
export function holding(collection, chosen) {
  const held = idsHeldIn(collection);
  const ids = idsHeldIn(chosen);
  const count = ids.filter((id) => held.includes(id)).length;
  if (count === 0) return 'none';
  return count === ids.length ? 'all' : 'some';
}

/** The list as the API orders it, with this one new or changed. @param {Summary[]} collections @param {Summary} changed */
export const withCollection = (collections, changed) =>
  [...withoutCollection(collections, changed.id), changed].sort((one, other) =>
    other.updatedAt.localeCompare(one.updatedAt),
  );

/** @param {Summary[]} collections @param {string} collectionId */
export const withoutCollection = (collections, collectionId) =>
  collections.filter(({ id }) => id !== collectionId);

/** Names a pending delete, for pendingKeys. @param {string} collectionId */
export const collectionKey = (collectionId) => `collection:${collectionId}`;

/** Always the same of the choices for a collection or a trip. @template T @param {string} id @param {T[]} choices @returns {T} */
export const choiceForId = (id, choices) =>
  choices[
    Array.from(id, (letter) => letter.charCodeAt(0)).reduce((sum, code) => sum + code, 0) %
      choices.length
  ];
