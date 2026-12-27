// @ts-check

/** @typedef {import('./tripDays.js').CostLine} CostLine */

/**
 * The rider's own lines of the costs, for another trip: without what was paid, and without the lines
 * about hotels and the fuel, which say nothing else.
 *
 * @param {CostLine[]} lines @returns {CostLine[]}
 */
export const plannedLines = (lines) =>
  lines
    .filter(({ stayId, isFuel }) => !stayId && !isFuel)
    .map(({ id, name, planned }) => ({ id, name, ...(planned && { planned }) }));
