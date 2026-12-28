// @ts-check

/** @typedef {import('./ridden.js').Card} Card */
/** @typedef {'all' | 'trip' | 'collection'} Filter */
/** @typedef {{ isMixed: boolean, filter: Filter, open: Card[], archived: Card[] }} Shelves */

/**
 * What the page of collections and trips shows, and what lies in its archive. There is something to choose
 * between only where there are both kinds, archived or not.
 *
 * @param {Card[]} cards @param {Filter} wanted @returns {Shelves}
 */
export function cardShelves(cards, wanted) {
  const isMixed = new Set(cards.map(({ kind }) => kind)).size > 1;
  const filter = isMixed ? wanted : 'all';
  const chosen = cards.filter(({ kind }) => filter === 'all' || kind === filter);
  return {
    isMixed,
    filter,
    open: chosen.filter(({ archived }) => !archived),
    archived: chosen.filter(({ archived }) => archived),
  };
}
