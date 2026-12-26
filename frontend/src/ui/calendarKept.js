// What this browser last put into a calendar of each trip, so that the next file changes or cancels it.

const keyOf = (tripId) => `bikebuddy-calendar-${tripId}`;

/** @param {string} tripId @returns {import('../lib/calendarFile.js').Kept[]} */
export function exportedEntries(tripId) {
  try {
    return JSON.parse(localStorage.getItem(keyOf(tripId))) ?? [];
  } catch {
    return []; // blocked, or not ours
  }
}

/** @param {string} tripId @param {import('../lib/calendarFile.js').Kept[]} entries */
export function keepExported(tripId, entries) {
  try {
    localStorage.setItem(keyOf(tripId), JSON.stringify(entries));
  } catch {
    // Without it, entries that are gone from the trip stay in the calendar.
  }
}
