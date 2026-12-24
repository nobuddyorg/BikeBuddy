'use strict';

// Roads built in memory along one meridian, so a latitude reads as kilometres.

const DEGREES_PER_KM = 1000 / 111320;

const latitudeAt = (km) => km * DEGREES_PER_KM;
const kmAt = (latitude) => latitude / DEGREES_PER_KM;
const stopAt = (km) => ({ lat: latitudeAt(km), lon: 0 });

/**
 * One maneuver between two places, in either direction, with a point at every kilometre.
 *
 * @param {{ fromKm: number, toKm: number, motorway?: boolean, seconds?: number }} options
 */
function stretchBetween({
  fromKm,
  toKm,
  motorway = false,
  seconds = Math.abs(toKm - fromKm) * 60,
}) {
  const [south, north] = [Math.min(fromKm, toKm), Math.max(fromKm, toKm)];
  const marks = [south];
  for (let km = Math.floor(south) + 1; km < north; km++) marks.push(km);
  marks.push(north);
  const points = marks.map((km) => [latitudeAt(km), 0]);
  return {
    motorway,
    km: north - south,
    seconds,
    points: fromKm > toKm ? points.reverse() : points,
  };
}

/**
 * The ride between two stops where the whole meridian is a motorway beside a country road. A stop
 * with a heading lies on the motorway: a ride that avoids it still has to reach the first junction
 * beyond when it starts there, and to join at that junction when it ends there.
 *
 * @param {{ from: object, to: object, motorways: boolean, junctionBeyond: (km: number) => number }} ride
 */
function rideBetween({ from, to, motorways, junctionBeyond }) {
  const [fromKm, toKm] = [kmAt(from.lat), kmAt(to.lat)];
  if (motorways) return [stretchBetween({ fromKm, toKm, motorway: true })];
  if (from.heading !== undefined) {
    const exitKm = junctionBeyond(fromKm);
    return [
      stretchBetween({ fromKm, toKm: exitKm, motorway: true }),
      stretchBetween({ fromKm: exitKm, toKm }),
    ];
  }
  if (to.heading !== undefined) {
    const entryKm = junctionBeyond(toKm);
    return [
      stretchBetween({ fromKm, toKm: entryKm }),
      stretchBetween({ fromKm: entryKm, toKm, motorway: true }),
    ];
  }
  return [stretchBetween({ fromKm, toKm })];
}

module.exports = { latitudeAt, kmAt, stopAt, stretchBetween, rideBetween };
