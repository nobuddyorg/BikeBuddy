// @ts-check

import {
  changed,
  changedAt,
  goneIf,
  hasId,
  helperParts,
  holdsId,
  without,
  withoutId,
} from './tripParts.js';

// The operations on what helps to plan a trip and is no part of its days: its list, costs and papers.

/** @typedef {import('./tripParts.js').Trip} Trip */
/** @typedef {import('./tripParts.js').Rule} Rule */
/** @typedef {import('./tripDays.js').ListItem} ListItem */
/** @typedef {import('./tripDays.js').CostLine} CostLine */
/** @typedef {import('./tripDays.js').Costs} Costs */
/** @typedef {import('./tripDays.js').Paper} Paper */

/** @type {Costs} */
const NO_COSTS = { lines: [] };
/** Said as empty: the API takes a field that is missing for one the page does not know. */
export const EMPTY_HELPERS = { list: [], costs: NO_COSTS, papers: [] };

/** @param {Trip} trip @param {(list: ListItem[]) => ListItem[]} change @returns {Trip} */
const withList = (trip, change) => ({ ...trip, list: change(trip.list ?? []) });
/** @param {Trip} trip @param {(costs: Costs) => Costs} change @returns {Trip} */
const withCosts = (trip, change) => ({ ...trip, costs: change(trip.costs ?? NO_COSTS) });
/** @param {Trip} trip @param {(lines: CostLine[]) => CostLine[]} change */
const withCostLines = (trip, change) =>
  withCosts(trip, (costs) => ({ ...costs, lines: change(costs.lines) }));
/** @param {Trip} trip @param {(papers: Paper[]) => Paper[]} change @returns {Trip} */
const withPapers = (trip, change) => ({ ...trip, papers: change(trip.papers ?? []) });

/**
 * Without those that are in the trip already.
 * @template {{ id: string }} T
 * @param {Trip} trip
 * @param {T[]} items
 * @returns {T[]}
 */
const unknown = (trip, items) => items.filter(({ id }) => !holdsId(trip, id));

/** @type {Rule['obstacle']} */
const itemGone = (trip, { itemId }) => goneIf(!hasId(helperParts(trip), itemId));
/** @type {Rule['obstacle']} */
const costGone = (trip, { costId }) => goneIf(!hasId(helperParts(trip), costId));
/** @type {Rule['obstacle']} */
const paperGone = (trip, { paperId }) => goneIf(!hasId(helperParts(trip), paperId));

/** @param {Pick<CostLine, 'stayId' | 'isFuel'>} one @param {Pick<CostLine, 'stayId' | 'isFuel'>} other */
const isAboutTheSame = (one, other) => one.stayId === other.stayId && one.isFuel === other.isFuel;

/** @type {Record<string, Rule>} */
const LIST_OPERATIONS = {
  /** `{ items }` */
  addListItems: {
    change: (trip, { items }) =>
      withList(trip, (list) => [...list, ...unknown(trip, /** @type {ListItem[]} */ (items))]),
  },

  /** `{ itemId, changes }`: its text or group */
  changeListItem: {
    obstacle: itemGone,
    change: (trip, { itemId, changes }) =>
      withList(trip, (list) => changedAt(list, itemId, (item) => ({ ...item, ...changes }))),
  },

  /** `{ itemIds }` */
  removeListItems: {
    change: (trip, { itemIds }) =>
      withList(trip, (list) => list.filter(({ id }) => !itemIds.includes(id))),
  },

  /** `{ itemId }` */
  tickListItem: {
    obstacle: itemGone,
    change: (trip, { itemId }) =>
      withList(trip, (list) => changedAt(list, itemId, (item) => ({ ...item, done: true }))),
  },

  /** `{ itemId }` */
  untickListItem: {
    obstacle: itemGone,
    change: (trip, { itemId }) =>
      withList(trip, (list) => changedAt(list, itemId, (item) => without(item, ['done']))),
  },

  /** `{ group, name }`: a group is there as long as a line names it, and joins one of that name */
  renameListGroup: {
    change: (trip, { group, name }) =>
      withList(trip, (list) =>
        list.map((item) => (item.group === group ? { ...item, group: name } : item)),
      ),
  },
};

/** @type {Record<string, Rule>} */
const COST_OPERATIONS = {
  /** `{ changes, unset }` of how many ride, how much the motorcycle takes and what a litre costs */
  setCostSettings: {
    change: (trip, change) => withCosts(trip, (costs) => changed(costs, change)),
  },

  /** `{ cost }` */
  addCost: {
    change: (trip, { cost }) =>
      withCostLines(trip, (lines) => [...lines, ...unknown(trip, [cost])]),
  },

  /** `{ costId, changes, unset }` */
  changeCost: {
    obstacle: costGone,
    change: (trip, { costId, ...change }) =>
      withCostLines(trip, (lines) => changedAt(lines, costId, (line) => changed(line, change))),
  },

  /** `{ costId }` */
  removeCost: {
    change: (trip, { costId }) => withCostLines(trip, (lines) => withoutId(lines, costId)),
  },

  /**
   * `{ line }` about a hotel or the fuel, without `paid` for nothing: two devices that both say what
   * was paid leave one line
   */
  setPaid: {
    change: (trip, { line }) =>
      withCostLines(trip, (lines) => {
        const known = lines.find((other) => isAboutTheSame(other, line));
        if (!line.paid) return lines.filter((other) => other !== known);
        if (!known) return [...lines, ...unknown(trip, [line])];
        return changedAt(lines, known.id, () => ({ ...line, id: known.id }));
      }),
  },
};

/** @type {Record<string, Rule>} */
const PAPER_OPERATIONS = {
  /** `{ paper }` */
  addPaper: {
    change: (trip, { paper }) =>
      withPapers(trip, (papers) => [...papers, ...unknown(trip, [paper])]),
  },

  /** `{ paperId, changes }` */
  changePaper: {
    obstacle: paperGone,
    change: (trip, { paperId, changes }) =>
      withPapers(trip, (papers) =>
        changedAt(papers, paperId, (paper) => ({ ...paper, ...changes })),
      ),
  },

  /** `{ paperId }` */
  removePaper: {
    change: (trip, { paperId }) => withPapers(trip, (papers) => withoutId(papers, paperId)),
  },
};

/** @type {Record<string, Rule>} */
export const HELPER_OPERATIONS = { ...LIST_OPERATIONS, ...COST_OPERATIONS, ...PAPER_OPERATIONS };
