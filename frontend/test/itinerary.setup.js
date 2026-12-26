import { readItinerary } from '../src/lib/itineraryText.js';

/** The names of the places of each day. */
export const placesIn = (text) => readItinerary(text).days.map(({ places }) => places);
/** A day as it is read, with what a test names of it. */
export const day = (parts) => ({
  title: '',
  places: [],
  isRest: false,
  km: 0,
  startsElsewhere: false,
  isWritten: true,
  ...parts,
});
