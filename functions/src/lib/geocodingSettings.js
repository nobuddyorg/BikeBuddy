// @ts-check
'use strict';

const { isLoopbackWebUrl } = require('./loopbackUrl');

/** @typedef {{ enabled: false } | { enabled: true, url: string, userAgent: string }} PlaceServiceSettings */
/** @typedef {Record<string, string | undefined>} Environment */

/** @type {PlaceServiceSettings} */
const OFF = Object.freeze({ enabled: false });

const isHttpsUrl = (value) => URL.canParse(value) && new URL(value).protocol === 'https:';

/**
 * Where a place service is and the name this app gives itself there, or off. Never throws: every handler
 * loads this, and a mistyped place setting must not stop the whole API.
 *
 * @param {{ purpose: string, urlName: string, userAgentName: string }} service
 * @returns {(environment: Environment, logError?: (message: string) => void) => PlaceServiceSettings}
 */
const settingsOf =
  ({ purpose, urlName, userAgentName }) =>
  (environment, logError = console.error) => {
    const { [urlName]: url, [userAgentName]: userAgent } = environment;
    if (!url) return OFF;
    if (!isHttpsUrl(url) && !isLoopbackWebUrl(url)) {
      logError(`${purpose} is off: ${urlName} must be an https URL or name a loopback host`);
      return OFF;
    }
    // The operators' terms refuse a library's default User-Agent.
    if (!userAgent?.trim()) {
      logError(`${purpose} is off: ${userAgentName} must name this app`);
      return OFF;
    }
    // Paths are added with their own slash.
    return { enabled: true, url: url.replace(/\/$/, ''), userAgent };
  };

/** Nominatim, for the place search. */
const geocodingSettings = settingsOf({
  purpose: 'Place search',
  urlName: 'GEOCODING_URL',
  userAgentName: 'GEOCODING_USER_AGENT',
});

/** The interpreter of an Overpass server, for places on the way. */
const overpassSettings = settingsOf({
  purpose: 'The search for places on the way',
  urlName: 'OVERPASS_URL',
  userAgentName: 'OVERPASS_USER_AGENT',
});

module.exports = { geocodingSettings, overpassSettings };
