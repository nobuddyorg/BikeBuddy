'use strict';

// A local stand-in for Valhalla: one motorway due north with a junction every 4 km, and two
// destinations that make it fail.

const { once } = require('node:events');
const { createServer } = require('node:http');
const { json } = require('node:stream/consumers');
const { valhallaLeg } = require('../fixtures/valhallaAnswers');
const { rideBetween, stopAt } = require('../fixtures/stretches');

const LOOPBACK = '127.0.0.1';
const JUNCTION_SPACING_KM = 4;
const PLANNED_KM = 30;

const START = stopAt(5600);
const PLANNABLE_STOPS = [START, stopAt(5600 + PLANNED_KM)];
const UNREACHABLE_STOPS = [START, { lat: 0, lon: 0 }];
const OUTAGE_STOPS = [START, { lat: 1, lon: 0 }];

const endsAt = (locations, [, destination]) => locations.at(-1).lat === destination.lat;

const junctionBeyond = (km) =>
  (Math.floor(km / JUNCTION_SPACING_KM + 0.01) + 1) * JUNCTION_SPACING_KM;

const toManeuver = ({ motorway, km, seconds, points }) => ({
  length: km,
  time: seconds,
  points,
  ...(motorway && { highway: true }),
});

function plannedTrip({ locations, costing_options: { motorcycle } }) {
  const motorways = motorcycle.use_highways === 1;
  return {
    legs: locations
      .slice(1)
      .map((to, index) =>
        valhallaLeg(
          rideBetween({ from: locations[index], to, motorways, junctionBeyond }).map(toManeuver),
        ),
      ),
  };
}

async function answer(request, response) {
  if (request.method !== 'POST' || request.url !== '/route') {
    response.writeHead(404).end();
    return;
  }
  const body = /** @type {any} */ (await json(request));
  if (endsAt(body.locations, OUTAGE_STOPS)) {
    response.writeHead(502, { 'Content-Type': 'text/html' }).end('<html>Bad gateway</html>');
    return;
  }
  const [status, document] = endsAt(body.locations, UNREACHABLE_STOPS)
    ? [400, { error_code: 442, error: 'No path could be found for input' }]
    : [200, { trip: plannedTrip(body) }];
  response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(document));
}

/** Starts the routing server on a free loopback port; `url` is what ROUTING_URL names. */
async function startRoutingStub() {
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
  PLANNED_KM,
  PLANNABLE_STOPS,
  UNREACHABLE_STOPS,
  OUTAGE_STOPS,
  startRoutingStub,
};
