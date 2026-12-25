'use strict';

// A local stand-in for Nominatim: two towns, a town hall, two hotels, a street
// and a search that makes it fail.

const { once } = require('node:events');
const { createServer } = require('node:http');
const {
  MILTENBERG_SEARCH,
  RUEDESHEIM_AM_RHEIN_SEARCH,
  RUEDESHEIM_AM_RHEIN_TOWN_HALL,
  AM_THORWENGERT,
  HOTELS_AROUND_MILTENBERG,
  NOTHING_THERE,
} = require('../fixtures/nominatimAnswers');

const LOOPBACK = '127.0.0.1';
const GEOCODING_USER_AGENT = 'BikeBuddy integration tests';

const FINDABLE_TEXT = 'Miltenberg';
const FOREST_CENTRED_TEXT = 'Rüdesheim am Rhein';
const UNKNOWN_TEXT = 'Nirgendwo';
const OUTAGE_TEXT = 'Ausfall';
const NAMED_POSITION = { lat: 49.7031, lon: 9.2642 };
const UNNAMED_POSITION = { lat: 0, lon: 0 };

const SEARCH_ANSWERS = new Map([
  [FINDABLE_TEXT, MILTENBERG_SEARCH],
  [FOREST_CENTRED_TEXT, RUEDESHEIM_AM_RHEIN_SEARCH],
  [`[amenity=townhall] ${FOREST_CENTRED_TEXT}`, RUEDESHEIM_AM_RHEIN_TOWN_HALL],
  ['[tourism=hotel]', HOTELS_AROUND_MILTENBERG],
]);

const isNamed = (parameters) => Number(parameters.get('lat')) === NAMED_POSITION.lat;

/** @returns {[number, unknown]} status and document */
function documentFor({ pathname, searchParams }) {
  if (pathname === '/search') {
    if (searchParams.get('q') === OUTAGE_TEXT) return [502, { error: 'Bad gateway' }];
    return [200, SEARCH_ANSWERS.get(searchParams.get('q')) ?? []];
  }
  if (pathname === '/reverse') return [200, isNamed(searchParams) ? AM_THORWENGERT : NOTHING_THERE];
  return [404, { error: 'Not found' }];
}

function answer(request, response) {
  // As the public server does with a client that does not say who it is.
  const [status, document] =
    request.headers['user-agent'] === GEOCODING_USER_AGENT
      ? documentFor(new URL(request.url, `http://${LOOPBACK}`))
      : [403, { error: 'Access denied' }];
  response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(document));
}

/** Starts the place service on a free loopback port; `url` is what GEOCODING_URL names. */
async function startGeocodingStub() {
  const server = createServer(answer);
  server.listen(0, LOOPBACK);
  await once(server, 'listening');
  return {
    url: `http://${LOOPBACK}:${server.address().port}`,
    close: async () => {
      const closed = once(server, 'close');
      server.close();
      // Keep-alive sockets from the host would otherwise hold it open.
      server.closeAllConnections();
      await closed;
    },
  };
}

module.exports = {
  GEOCODING_USER_AGENT,
  FINDABLE_TEXT,
  FOREST_CENTRED_TEXT,
  UNKNOWN_TEXT,
  OUTAGE_TEXT,
  NAMED_POSITION,
  UNNAMED_POSITION,
  startGeocodingStub,
};
