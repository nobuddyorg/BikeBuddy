// @ts-check
'use strict';

const { simplifyToTarget } = require('./simplify');

// As many as a stored track keeps, so a satnav accepts the download.
const MAX_ROUTE_POINTS = 5000;
// Five decimals are about a metre.
const COORDINATE_SCALE = 1e5;

const roundCoordinate = (value) => Math.round(value * COORDINATE_SCALE) / COORDINATE_SCALE;
const roundToTenth = (value) => Math.round(value * 10) / 10;

/** @param {import('./motorwayAllowance').Route & { withinMotorwayLimit: boolean }} route */
function toPlannedRouteResponse({
  points,
  distanceKm,
  durationSeconds,
  motorwayKm,
  withinMotorwayLimit,
}) {
  return {
    points: simplifyToTarget(points, { targetCount: MAX_ROUTE_POINTS }).map((point) =>
      point.map(roundCoordinate),
    ),
    distanceKm: roundToTenth(distanceKm),
    durationSeconds: Math.round(durationSeconds),
    motorwayKm: roundToTenth(motorwayKm),
    withinMotorwayLimit,
  };
}

module.exports = { MAX_ROUTE_POINTS, toPlannedRouteResponse };
