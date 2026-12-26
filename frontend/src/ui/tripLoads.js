import { tripWords } from './tripSentences.js';

/** Said at the hotel, where it can be settled. */
const AT_THE_HOTEL = 'afterCheckIn';

/**
 * What makes a day too much, in the words of the hints.
 *
 * @param {import('./tripKnown.js').Known} known @param {string} dayId
 * @returns {string[]}
 */
export const loadSentences = (known, dayId) =>
  (known.loads.get(dayId) ?? [])
    .filter(({ kind }) => kind !== AT_THE_HOTEL)
    // As if a dialog settled it: only the text is wanted here.
    .map(({ kind }) => tripWords().hint({ kind, dayId, dialog: 'none' }, known).text);
