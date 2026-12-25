'use strict';

// Roads built in memory along one meridian, so a latitude reads as kilometres.

const DEGREES_PER_KM = 1000 / 111320;

const latitudeAt = (km) => km * DEGREES_PER_KM;
const kmAt = (latitude) => latitude / DEGREES_PER_KM;
/** Hills 10 km from top to top, 100 to 500 m high: at most 126 m up or down a kilometre. */
const heightAt = (km) => 300 + 200 * Math.sin((km / 10) * 2 * Math.PI);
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
    heights: [],
    toll: false,
    ferry: false,
    timeRestricted: false,
  };
}

/**
 * The ride between two stops where the whole meridian is a motorway beside a country road. A stop
 * with a heading lies on the motorway: a ride that avoids it still has to reach the first junction
 * beyond when it starts there, and to join at the last junction before when it ends there.
 *
 * @param {{ from: object, to: object, motorways: boolean,
 *   junctionFrom: (km: number, direction: { northward: boolean }) => number }} ride `junctionFrom` is
 *   the nearest junction in that direction
 */
function rideBetween({ from, to, motorways, junctionFrom }) {
  const [fromKm, toKm] = [kmAt(from.lat), kmAt(to.lat)];
  const northward = toKm > fromKm;
  const onTheWay = (km) => Math.min(Math.max(km, Math.min(fromKm, toKm)), Math.max(fromKm, toKm));
  const exits = from.heading !== undefined;
  const joins = to.heading !== undefined;
  const exitKm = exits ? onTheWay(junctionFrom(fromKm, { northward })) : fromKm;
  const entryKm = joins ? onTheWay(junctionFrom(toKm, { northward: !northward })) : toKm;
  const hasRoadBetween = northward ? exitKm < entryKm : exitKm > entryKm;
  if (motorways || !hasRoadBetween) return [stretchBetween({ fromKm, toKm, motorway: true })];
  return [
    ...(exits ? [stretchBetween({ fromKm, toKm: exitKm, motorway: true })] : []),
    stretchBetween({ fromKm: exitKm, toKm: entryKm }),
    ...(joins ? [stretchBetween({ fromKm: entryKm, toKm, motorway: true })] : []),
  ];
}

/** Junctions at `junctionsKm` as `rideBetween` asks for them. */
const junctionsAt =
  (junctionsKm) =>
  (km, { northward }) =>
    northward
      ? (junctionsKm.find((junctionKm) => junctionKm > km + 0.001) ?? Infinity)
      : (junctionsKm.findLast((junctionKm) => junctionKm < km - 0.001) ?? -Infinity);

module.exports = {
  latitudeAt,
  kmAt,
  heightAt,
  stopAt,
  stretchBetween,
  rideBetween,
  junctionsAt,
};
