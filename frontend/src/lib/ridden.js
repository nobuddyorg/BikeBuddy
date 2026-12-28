// @ts-check

import { daysBetween } from './localDates.js';
import { isOver } from './tripSummaries.js';

/** @typedef {{ isRidden: boolean, km?: number }} Item a ride, a planned route, or a day of a trip */
/** @typedef {{ state: 'empty' | 'planned' | 'partly' | 'ridden', ridden: number, total: number }} Progress */
/** @typedef {{ id: string, distance?: number | null, isUnknown?: boolean }} Tour `isUnknown` while the list of tours is missing: then no more than its id is known */
/** @typedef {{ id: string, distanceKm?: number, isUnknown?: boolean }} Plan likewise */
/**
 * @typedef {{
 *   id: string, kind: string, name: string, updatedAt: string, tourIds: string[], planIds?: string[],
 *   coverUrl?: string, archived?: boolean, startDate?: string, dayCount?: number, ridesByDay?: string[][], distanceKm?: number,
 * }} Summary a row of the API's list of collections and trips
 */
/**
 * @typedef {Summary & {
 *   progress: Progress, count: number, km?: number, riddenKm: number, time: 'now' | 'ahead' | 'over' | '',
 *   dayNumber?: number,
 * }} Card `dayNumber`: that of today while a trip runs; `count`: what a collection holds, or the days of a trip; `km` is unknown while a trip waits
 *   for a route, or a list is missing
 */

/**
 * How far a collection or a trip has been ridden. Worked out wherever it is shown, and never stored.
 *
 * @param {Item[]} items
 * @returns {Progress}
 */
export function ridden(items) {
  const total = items.length;
  const count = items.filter(({ isRidden }) => isRidden).length;
  const counts = { ridden: count, total };
  if (total === 0) return { state: 'empty', ...counts };
  if (count === 0) return { state: 'planned', ...counts };
  return { state: count === total ? 'ridden' : 'partly', ...counts };
}

/** @param {{ km?: number }[]} items */
const kilometres = (items) => items.reduce((sum, { km }) => sum + (km ?? 0), 0);

/** @param {Item[]} items what is known of their lengths @returns {{ riddenKm: number, km: number }} */
export const lengthOf = (items) => ({
  riddenKm: kilometres(items.filter(({ isRidden }) => isRidden)),
  km: kilometres(items),
});

/** @template {{ id: string }} T @param {T[]} all @param {string[]} [ids] */
function withIdIn(all, ids) {
  const wanted = new Set(ids);
  return all.filter(({ id }) => wanted.has(id));
}

/** @param {Summary} summary @param {{ tours: Tour[], plans: Plan[] }} account */
function itemsOf({ tourIds, planIds }, { tours, plans }) {
  return [
    ...withIdIn(tours, tourIds).map(({ distance, isUnknown }) => ({
      isRidden: true,
      km: distance ?? 0,
      isUnknown,
    })),
    ...withIdIn(plans, planIds).map(({ distanceKm, isUnknown }) => ({
      isRidden: false,
      km: distanceKm,
      isUnknown,
    })),
  ];
}

/** @param {{ startDate?: string, dayCount?: number }} trip @param {string} today @returns {'now' | 'ahead' | 'over' | ''} '' without a date */
export function timeOf({ startDate, dayCount = 1 }, today) {
  if (!startDate) return '';
  if (isOver({ startDate, dayCount }, today)) return 'over';
  return startDate <= today ? 'now' : 'ahead';
}

/** @param {Summary} trip @param {{ tours: Tour[], today: string }} known */
function tripCard(trip, { tours, today }) {
  const { tourIds, ridesByDay = [], dayCount = 0, distanceKm } = trip;
  const own = withIdIn(tours, tourIds);
  const days = ridesByDay.map((rides) => ({
    isRidden: withIdIn(own, rides).length > 0,
  }));
  const time = timeOf(trip, today);
  return {
    ...trip,
    progress: ridden(days),
    count: dayCount,
    ...(distanceKm !== undefined && { km: distanceKm }),
    riddenKm: kilometres(own.map(({ distance }) => ({ km: distance ?? 0 }))),
    time,
    ...(time === 'now' && { dayNumber: daysBetween(String(trip.startDate), today) + 1 }),
  };
}

/**
 * What the page of collections and trips shows of each. What was deleted since counts no more.
 *
 * @param {Summary[]} summaries
 * @param {{ tours: Tour[], plans: Plan[], today: string }} account `today` where the rider is, 'YYYY-MM-DD'
 * @returns {Card[]}
 */
export const collectionCards = (summaries, { tours, plans, today }) =>
  summaries.map((summary) => {
    if (summary.kind === 'trip') return tripCard(summary, { tours, today });
    const items = itemsOf(summary, { tours, plans });
    const progress = ridden(items);
    const length = items.some(({ isUnknown }) => isUnknown) ? { riddenKm: 0 } : lengthOf(items);
    return {
      ...summary,
      progress,
      count: items.length,
      ...length,
      time: '',
    };
  });

/** A trip that runs, then those ahead, then what is partly ridden, then all else. @param {Card} card */
function rankOf({ time, progress }) {
  if (time === 'now') return 0;
  if (time === 'ahead') return 1;
  return progress.state === 'partly' ? 2 : 3;
}

const RANK_AHEAD = 1;

/** @param {Card} one @param {Card} other */
const byChange = (one, other) => other.updatedAt.localeCompare(one.updatedAt);

/** @param {Card} one @param {Card} other */
function byState(one, other) {
  const rank = rankOf(one);
  if (rank !== rankOf(other)) return rank - rankOf(other);
  if (rank > RANK_AHEAD) return byChange(one, other);
  return String(one.startDate).localeCompare(String(other.startDate)) || byChange(one, other);
}

/** What the sort button of the page offers, the first one being the usual order. */
export const CARD_ORDERS = ['state', 'changed', 'name'];

/**
 * @param {Card[]} cards
 * @param {{ order: string, locale: string }} choice one of CARD_ORDERS; any other is the usual one
 */
export function sortedCards(cards, { order, locale }) {
  const { compare } = new Intl.Collator(locale);
  const byName = (/** @type {Card} */ one, /** @type {Card} */ other) =>
    compare(one.name, other.name);
  const sorters = new Map([
    ['changed', byChange],
    ['name', byName],
  ]);
  return cards.toSorted(sorters.get(order) ?? byState);
}
