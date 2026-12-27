'use strict';

// A local stand-in for Valhalla: one motorway due north, or leaning towards where a leg ends, with a
// junction every 4 km, over hills whose heights it knows, and two destinations that make it fail. A
// side road runs along it, for whoever wants an alternative or avoids a position in between. Further north
// a pass is closed in winter: a longer road leads round it, and none to a place upon it. What is only
// passed changes nothing, and what can be reached in a time is a square.

const { once } = require('node:events');
const { createServer } = require('node:http');
const { json } = require('node:stream/consumers');
const { valhallaLeg } = require('../fixtures/valhallaAnswers');
const { heightAt, kmAt, rideBetween, stopAt } = require('../fixtures/stretches');

const LOOPBACK = '127.0.0.1';
const JUNCTION_SPACING_KM = 4;
const SIDE_ROAD_DEGREES = 0.01;
const PLANNED_KM = 30;

const START = stopAt(5600);
const PLANNABLE_STOPS = [START, stopAt(5600 + PLANNED_KM)];
const UNREACHABLE_STOPS = [START, { lat: 0, lon: 0 }];
const OUTAGE_STOPS = [START, { lat: 1, lon: 0 }];

const PASS = { from: stopAt(5700), to: stopAt(5710) };
const PASS_DETOUR_KM = 25;
const WINTER_MONTHS = ['11', '12', '01', '02', '03', '04'];
const OVER_THE_PASS = [stopAt(5690), stopAt(5720)];
const UP_THE_PASS = [stopAt(5690), stopAt(5705)];

const endsAt = (locations, [, destination]) => locations.at(-1).lat === destination.lat;

const junctionFrom = (km, { northward }) =>
  JUNCTION_SPACING_KM *
  (northward
    ? Math.floor(km / JUNCTION_SPACING_KM + 0.01) + 1
    : Math.ceil(km / JUNCTION_SPACING_KM - 0.01) - 1);

const toManeuver = ({ motorway, timeRestricted, km, seconds, points }) => ({
  length: km,
  time: seconds,
  points,
  ...(timeRestricted && { has_time_restrictions: true }),
  ...(motorway && { highway: true, toll: true }),
});

const onSideRoad = (stretch) => ({
  ...stretch,
  points: stretch.points.map(([latitude, longitude], index) => [
    latitude,
    index === 0 || index === stretch.points.length - 1 ? longitude : longitude + SIDE_ROAD_DEGREES,
  ]),
});

// The meridian leant over, so that a leg between two real places ends at both of them.
const leantTowards =
  ({ from, to }) =>
  (stretch) => ({
    ...stretch,
    points: stretch.points.map(([latitude, longitude]) => {
      const share = (latitude - from.lat) / (to.lat - from.lat || 1);
      return [latitude, longitude + from.lon + share * (to.lon - from.lon)];
    }),
  });

const liesBetween = ({ lat }, { from, to }) =>
  lat > Math.min(from.lat, to.lat) && lat < Math.max(from.lat, to.lat);

const leadsOverPass = ({ from, to }) =>
  Math.min(from.lat, to.lat) < PASS.to.lat && Math.max(from.lat, to.lat) > PASS.from.lat;
const isOnPass = (place) => liesBetween(place, PASS);
/** Without a time it counts as open, and says that it is not always. */
const isWinter = (time) => time !== undefined && WINTER_MONTHS.includes(time.value.slice(5, 7));

const roundPass = (stretch) => ({ ...onSideRoad(stretch), km: stretch.km + PASS_DETOUR_KM });
const overPass = (stretch) => ({ ...stretch, timeRestricted: true });

// At every interval, and the last one at the end of the leg.
function heightsBetween({ from, to }, intervalMeters) {
  const [fromKm, toKm] = [kmAt(from.lat), kmAt(to.lat)];
  const steps = Math.ceil((Math.abs(toKm - fromKm) * 1000) / intervalMeters);
  return Array.from({ length: steps + 1 }, (_, step) =>
    heightAt(
      step === steps ? toKm : fromKm + (Math.sign(toKm - fromKm) * step * intervalMeters) / 1000,
    ),
  );
}

function plannedTrip(
  {
    locations,
    costing_options: { motorcycle },
    exclude_locations: avoided = [],
    elevation_interval: interval,
    date_time: time,
  },
  { bySideRoad },
) {
  const motorways = motorcycle.use_highways === 1;
  const stops = locations.filter(({ type }) => type !== 'through');
  return {
    legs: stops.slice(1).map((to, index) => {
      const ends = { from: stops[index], to };
      const isBlocked = avoided.some((position) => liesBetween(position, ends));
      const onPass = isWinter(time) ? roundPass : overPass;
      const stretches = rideBetween({ ...ends, motorways, junctionFrom }).map((stretch) =>
        leadsOverPass(ends) ? onPass(stretch) : stretch,
      );
      return {
        ...valhallaLeg(
          (bySideRoad || isBlocked ? stretches.map(onSideRoad) : stretches)
            .map(leantTowards(ends))
            .map(toManeuver),
        ),
        ...(interval && { elevation: heightsBetween(ends, interval) }),
      };
    }),
  };
}

const plannedAnswer = (body) => ({
  trip: plannedTrip(body, { bySideRoad: false }),
  ...(body.alternates && { alternates: [{ trip: plannedTrip(body, { bySideRoad: true }) }] }),
});

// A square about as far as the motorway goes in that time.
function reachAnswer({ locations: [{ lat, lon }], contours: [{ time }] }) {
  const degrees = time / 100;
  const edge = [
    [lon - degrees, lat - degrees],
    [lon + degrees, lat - degrees],
    [lon + degrees, lat + degrees],
    [lon - degrees, lat + degrees],
    [lon - degrees, lat - degrees],
  ];
  return { features: [{ geometry: { type: 'Polygon', coordinates: [edge] } }] };
}

const ANSWERS = { '/route': plannedAnswer, '/isochrone': reachAnswer };

async function answer(request, response) {
  const documentOf = ANSWERS[request.url];
  if (request.method !== 'POST' || !documentOf) {
    response.writeHead(404).end();
    return;
  }
  const body = /** @type {any} */ (await json(request));
  if (endsAt(body.locations, OUTAGE_STOPS)) {
    response.writeHead(502, { 'Content-Type': 'text/html' }).end('<html>Bad gateway</html>');
    return;
  }
  const isCutOff =
    endsAt(body.locations, UNREACHABLE_STOPS) ||
    (isWinter(body.date_time) && body.locations.some(isOnPass));
  const [status, document] = isCutOff
    ? [400, { error_code: 442, error: 'No path could be found for input' }]
    : [200, documentOf(body)];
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
  PASS_DETOUR_KM,
  OVER_THE_PASS,
  UP_THE_PASS,
  startRoutingStub,
};
