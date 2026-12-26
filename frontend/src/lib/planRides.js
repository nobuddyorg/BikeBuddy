// @ts-check

/** @typedef {import('./collections.js').Operation} Operation */
/** @typedef {{ planId: string, tourId: string }} Pair a ride and the planned route it may have been */

// The oldest go, so that the list on the device ends somewhere.
const MOST_REFUSED = 200;

const nameOf = (/** @type {Pair} */ { planId, tourId }) => `${planId}/${tourId}`;

/** @param {string[]} refused as `withRefused` made it @returns {(pair: Pair) => boolean} */
export const isRefused = (refused) => (pair) => refused.includes(nameOf(pair));

/** What the rider said no to, with more of it. @param {string[]} refused @param {Pair[]} pairs */
export const withRefused = (refused, pairs) =>
  [...new Set([...refused, ...pairs.map(nameOf)])].slice(-MOST_REFUSED);

/** Whether the ride has the plan's place. @param {{ tourIds: string[], planIds: string[] }} collection @param {Pair} pair */
export const isRiddenIn = ({ tourIds, planIds }, { planId, tourId }) =>
  tourIds.includes(tourId) && !planIds.includes(planId);

/**
 * Of a ride in several recordings the first takes the place of the plan, and the others come with it.
 *
 * @param {{ planId: string, tourIds: string[] }} ride
 * @returns {Operation[]}
 */
export const ridesInPlace = ({ planId, tourIds: [tourId, ...others] }) => [
  { kind: 'ridePlan', planId, tourId },
  ...others.map((other) => ({ kind: 'add', tourIds: [other] })),
];

/**
 * All rides, for the rider to choose the one that was a plan: those that go there first.
 *
 * @template {{ id: string, createdAt: string }} T
 * @param {{ tours: T[], fittingIds: string[] }} known `fittingIds`, the best first
 * @returns {{ fitting: T[], others: T[] }} `others` with the newest first
 */
export const ridesToChoose = ({ tours, fittingIds }) => ({
  fitting: fittingIds.flatMap((tourId) => tours.filter(({ id }) => id === tourId)),
  others: tours
    .filter(({ id }) => !fittingIds.includes(id))
    .sort((one, other) => other.createdAt.localeCompare(one.createdAt)),
});
