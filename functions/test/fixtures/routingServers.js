'use strict';

// Routing servers built in memory, each with the requests it was sent.

const { junctionsAt, rideBetween } = require('./stretches');

/** A routing server for one motorway due north with junctions at `junctionsKm`. */
function motorwayWithJunctions(junctionsKm) {
  const requests = [];
  const junctionFrom = junctionsAt(junctionsKm);
  const findRoutes = async (request) => {
    requests.push(request);
    const { stops, motorways } = request;
    const legs = stops.slice(1).map((to, index) => ({
      stretches: rideBetween({ from: stops[index], to, motorways, junctionFrom }),
    }));
    return [legs];
  };
  return { requests, findRoutes };
}

/** A routing server that gives prepared answers in turn. */
function scriptedServer(answers) {
  const remaining = [...answers];
  const requests = [];
  const findRoutes = async (request) => {
    requests.push(request);
    return remaining.shift();
  };
  return { requests, findRoutes };
}

module.exports = { motorwayWithJunctions, scriptedServer };
