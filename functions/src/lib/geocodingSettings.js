// @ts-check
'use strict';

const { isLoopbackWebUrl } = require('./loopbackUrl');

/** @typedef {{ enabled: false } | { enabled: true, url: string, userAgent: string }} GeocodingSettings */

/** @type {GeocodingSettings} */
const OFF = Object.freeze({ enabled: false });

const isHttpsUrl = (value) => URL.canParse(value) && new URL(value).protocol === 'https:';

/**
 * The place service and the name this app gives itself there, or off. Never throws: every handler
 * loads this, and a mistyped place setting must not stop the whole API.
 *
 * @param {Record<string, string | undefined>} environment
 * @param {(message: string) => void} [logError]
 * @returns {GeocodingSettings}
 */
function geocodingSettings(environment, logError = console.error) {
  const { GEOCODING_URL: url, GEOCODING_USER_AGENT: userAgent } = environment;
  if (!url) return OFF;
  if (!isHttpsUrl(url) && !isLoopbackWebUrl(url)) {
    logError('Place search is off: GEOCODING_URL must be an https URL or name a loopback host');
    return OFF;
  }
  // Nominatim's usage policy refuses a library's default User-Agent.
  if (!userAgent?.trim()) {
    logError('Place search is off: GEOCODING_USER_AGENT must name this app');
    return OFF;
  }
  // Paths are added with their own slash.
  return { enabled: true, url: url.replace(/\/$/, ''), userAgent };
}

module.exports = { geocodingSettings };
