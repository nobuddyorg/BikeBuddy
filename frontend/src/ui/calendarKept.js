// What this browser last put into a calendar of each trip, so that the next file changes or cancels it.
import { readStored, store } from './deviceStorage.js';
import { CALENDAR_KEY_PREFIX } from './offlineStore.js';

const keyOf = (tripId) => `${CALENDAR_KEY_PREFIX}${tripId}`;

/** @param {string} tripId @returns {import('../lib/calendarFile.js').Kept[]} */
export function exportedEntries(tripId) {
  try {
    return JSON.parse(readStored(keyOf(tripId))) ?? [];
  } catch {
    return []; // none yet, or not ours
  }
}

/** @param {string} tripId @param {import('../lib/calendarFile.js').Kept[]} entries */
export function keepExported(tripId, entries) {
  // Where it is blocked, entries that are gone from the trip stay in the calendar.
  store(keyOf(tripId), JSON.stringify(entries));
}
