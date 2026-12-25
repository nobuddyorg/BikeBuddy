// @ts-check

/** @typedef {{ kind: string, stayId?: string, name?: string, lat?: number, lon?: number }} End */
/** @typedef {{ id: string, name: string, address: string, lat: number, lon: number, phone?: string, website?: string }} Stay */
/** @typedef {{ id: string, name: string, lat: number, lon: number, through?: true }} Stop */
/** @typedef {{ id: string, title: string, stops: Stop[], end: End, skipped?: true }} Day */
/** @typedef {{ name: string, start: { name: string, lat: number, lon: number }, days: Day[], stays: Stay[] }} Trip */

/** Where a day ends; nothing while its night is open. @param {Trip} trip @param {End} end */
export function endPlace(trip, end) {
  if (end.kind === 'start') return trip.start;
  if (end.kind === 'stay') {
    const { name, address, lat, lon } = /** @type {Stay} */ (
      trip.stays.find(({ id }) => id === end.stayId)
    );
    return { name: name || address, lat, lon };
  }
  return end.kind === 'place'
    ? { name: end.name ?? '', lat: Number(end.lat), lon: Number(end.lon) }
    : undefined;
}

/**
 * What to call each day that counts: by its title, else by where it starts and ends.
 *
 * @param {Trip} trip
 * @returns {Map<string, string>} '' while no place has a name
 */
export function dayNames(trip) {
  const active = trip.days.filter(({ skipped }) => !skipped);
  return new Map(
    active.map(({ id, title, end }, index) => {
      const from = index === 0 ? trip.start : endPlace(trip, active[index - 1].end);
      const names = [from?.name, endPlace(trip, end)?.name].filter(Boolean);
      return [id, title || [...new Set(names)].join(' – ')];
    }),
  );
}
