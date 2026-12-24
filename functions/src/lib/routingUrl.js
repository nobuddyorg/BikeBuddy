// @ts-check
'use strict';

const PUBLIC_VALHALLA_URL = 'https://valhalla1.openstreetmap.de';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost']);

/**
 * The public routing server, or the local stand-in tests name in ROUTING_URL: riders' stops never
 * go to any other host.
 *
 * @param {Record<string, string | undefined>} environment
 */
function routingUrl(environment) {
  const override = environment.ROUTING_URL;
  if (!override) return PUBLIC_VALHALLA_URL;
  if (!LOOPBACK_HOSTS.has(new URL(override).hostname)) {
    throw new Error('ROUTING_URL must name a loopback host');
  }
  return override;
}

module.exports = { routingUrl };
