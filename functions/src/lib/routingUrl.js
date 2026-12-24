// @ts-check
'use strict';

const { isLoopbackWebUrl } = require('./loopbackUrl');

const PUBLIC_VALHALLA_URL = 'https://valhalla1.openstreetmap.de';

/**
 * The public routing server, or the local stand-in tests name in ROUTING_URL: riders' stops never
 * go to any other host.
 *
 * @param {Record<string, string | undefined>} environment
 */
function routingUrl(environment) {
  const override = environment.ROUTING_URL;
  if (!override) return PUBLIC_VALHALLA_URL;
  if (!isLoopbackWebUrl(override)) throw new Error('ROUTING_URL must name a loopback host');
  return override;
}

module.exports = { routingUrl };
