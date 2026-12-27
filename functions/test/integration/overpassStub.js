'use strict';

// A local stand-in for an Overpass server: four petrol stations in the Alps, and a circle for which it
// runs out of time, which the public servers answer with 200.

const { once } = require('node:events');
const { createServer } = require('node:http');
const { text } = require('node:stream/consumers');
const FUEL_IN_THE_ALPS = require('../fixtures/services/overpass-fuel-alps.json');
const OUT_OF_TIME = require('../fixtures/services/overpass-out-of-time.json');

const LOOPBACK = '127.0.0.1';
const PATH = '/api/interpreter';
const OVERPASS_USER_AGENT = 'BikeBuddy integration tests';
const IN_THE_ALPS = { lat: 46.6341, lon: 8.5962 };
const TOO_BUSY_AT = { lat: 10, lon: 10 };
const NOTHING = { elements: [] };

/** @param {string} query @returns {object} */
function documentFor(query) {
  if (query.includes(`,${TOO_BUSY_AT.lat},${TOO_BUSY_AT.lon})`)) return OUT_OF_TIME;
  const isFuelInTheAlps = query.includes('"amenity"="fuel"') && query.includes(',46.63,8.6)');
  return isFuelInTheAlps ? FUEL_IN_THE_ALPS : NOTHING;
}

async function answer(request, response) {
  const isKnown =
    request.method === 'POST' &&
    request.url === PATH &&
    request.headers['user-agent'] === OVERPASS_USER_AGENT;
  if (!isKnown) {
    response.writeHead(403, { 'Content-Type': 'text/html' }).end('<html>Access denied</html>');
    return;
  }
  const query = new URLSearchParams(await text(request)).get('data') ?? '';
  response
    .writeHead(200, { 'Content-Type': 'application/json' })
    .end(JSON.stringify(documentFor(query)));
}

/** Starts the server on a free loopback port; `url` is what OVERPASS_URL names. */
async function startOverpassStub() {
  const server = createServer(answer);
  server.listen(0, LOOPBACK);
  await once(server, 'listening');
  return {
    url: `http://${LOOPBACK}:${server.address().port}${PATH}`,
    close: async () => {
      const closed = once(server, 'close');
      server.close();
      // Keep-alive sockets from the host would otherwise hold it open.
      server.closeAllConnections();
      await closed;
    },
  };
}

module.exports = { OVERPASS_USER_AGENT, IN_THE_ALPS, TOO_BUSY_AT, startOverpassStub };
