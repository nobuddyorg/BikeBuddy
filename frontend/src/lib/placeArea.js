// @ts-check

import { cutText } from './format.js';
import { MAX_NAME_LENGTH } from './tripLimits.js';

// In which country and regions a place lies, by the codes of ISO 3166: what public holidays go by.

/** @typedef {{ countryCode?: string, regionCodes?: string[] }} Area */

export const AREA_FIELDS = /** @type {const} */ (['countryCode', 'regionCodes']);

/** What a search knows of it, as the trip stores it. @param {Area} place @returns {Area} */
export const areaOf = ({ countryCode, regionCodes }) => ({
  ...(countryCode && { countryCode }),
  ...(regionCodes && { regionCodes }),
});

/**
 * What a search has found, as the trip stores a place.
 *
 * @param {{ name: string, lat: number, lon: number } & Area} found
 */
export const placeFrom = ({ name, lat, lon, ...found }) => ({
  name: cutText(name, MAX_NAME_LENGTH),
  lat,
  lon,
  ...areaOf(found),
});
