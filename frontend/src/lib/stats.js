// @ts-check

/** @typedef {{ id: string, name?: string, createdAt?: string, distance?: number | null }} Tour */
/** @typedef {{ year: number, distance: number, count: number }} Year */

/** @param {Tour[]} tours @returns {{ distance: number, count: number, average: number, longestTour: Tour | undefined, perYear: Year[] }} */
export function computeTourStats(tours) {
  let total = 0;
  let longestTour = tours[0];
  /** @type {Map<number, Year>} */
  const byYear = new Map();

  for (const tour of tours) {
    const distance = tour.distance || 0;
    total += distance;
    if (distance > (longestTour.distance || 0)) longestTour = tour;

    const year = new Date(String(tour.createdAt)).getFullYear();
    if (Number.isNaN(year)) continue; // no date to attribute this ride to a year

    const entry = byYear.get(year) ?? { year, distance: 0, count: 0 };
    entry.distance += distance;
    entry.count += 1;
    byYear.set(year, entry);
  }

  return {
    distance: total,
    count: tours.length,
    average: total / Math.max(1, tours.length),
    longestTour,
    perYear: [...byYear.values()].sort((a, b) => b.year - a.year),
  };
}
