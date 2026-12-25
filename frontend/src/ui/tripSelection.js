// What is selected in the open trip, the same in the list and on the map: a day, or a hotel or a stop
// of it. Whoever draws hears of it as TRIP_SELECTED.
import { state } from './state.js';
import { announce, TRIP_SELECTED } from './events.js';
import { syncUrl } from './router.js';

/** @typedef {{ dayId: string, stayId: string, stopId: string }} Selection '' for what is not selected */

/** @type {Selection} */
const NOTHING = { dayId: '', stayId: '', stopId: '' };

let selection = NOTHING;

export const selectedInTrip = () => selection;

/**
 * Selects from anywhere: a row, a line, a pin, a hint. A hotel or stop comes with its day; without
 * any, nothing is selected any more. The address keeps the day.
 *
 * @param {Partial<Selection>} selected
 */
export function selectInTrip(selected) {
  selection = { ...NOTHING, ...selected };
  state.openDayId = selection.dayId;
  syncUrl();
  announce(TRIP_SELECTED);
}

/** The trip is closed, or another one opens. */
export function forgetSelection() {
  selection = NOTHING;
}
