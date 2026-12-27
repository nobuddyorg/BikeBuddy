// @ts-check

import { splitPoint } from './dayLoad.js';
import { outlineOf } from './dayPlaces.js';
import { placesAlong } from './daySchedule.js';
import { distanceKm, kilometresAlong } from './earthDistance.js';
import { placeFrom } from './placeArea.js';
import { distanceToSegment, shareAlongSegment } from './routeSection.js';
import { TRIP_DEFAULTS } from './tripOperations.js';

/** @typedef {import('./tripDays.js').Position} Position */
/** @typedef {import('./tripDays.js').Place} Place */
/** @typedef {[number, number]} LatLon */
/** @typedef {{ places: Place[], isRoundTrip: boolean }} DraftWay `places` from the start over the wishes to the end, which is the start again on a round trip */
/** @typedef {{ days: number } | { hoursPerDay: number }} Division */
/** @typedef {{ points: LatLon[], distanceKm: number, durationSeconds: number, pace: [number, number][] }} DraftRoute as `requestRoute` answers it */
/** @typedef {{ km: number, seconds: number, place: Place }} Night where on the route it is, its name '' until it is looked up */
/** @typedef {{ route: DraftRoute, kms: number[], places: Place[], nights: Night[] }} Draft `kms` says how far along each point of the route is */
/** @typedef {{ place: Place, km: number, seconds: number, points: LatLon[] }} DraftDay where the day ends, how far and how long it is, and its line */

/** Longer first drafts say little: the rider divides the way. */
export const MAX_DRAFT_DAYS = 14;
/** The API takes ten places for a route, two of them the start and the end. */
export const MAX_DRAFT_WISHES = 8;
// The routing server refuses more between all places of one request.
const MAX_CROW_KM = 1500;
// The same door, as for the days of a trip (tripRides.js).
const SAME_PLACE_KM = 0.25;
// Two passes of a place that differ by less count as equally near.
const SAME_PASS_KM = 0.3;
// On a winding road, a town 10 km from the cut is about as far as this.
const MOST_MOVED_KM = 20;
const KM_PER_DEGREE = 111.2;
const HERE = { x: 0, y: 0 };

/** How many days a ride takes at so many hours a day. @param {{ seconds: number, hoursPerDay: number }} ride */
export const daysFor = ({ seconds, hoursPerDay }) => Math.ceil(seconds / (hoursPerDay * 3600));

/**
 * Where the riding time of a route is cut into equal days: one second count for each night, none for the
 * end.
 *
 * @param {{ seconds: number, days: number }} ride at least one day
 * @returns {number[]}
 */
export const cutDays = ({ seconds, days }) =>
  Array.from({ length: days - 1 }, (_, night) => Math.round((seconds * (night + 1)) / days));

/** @param {Position} one @param {Position} other */
const isSamePlace = (one, other) => distanceKm(one, other) <= SAME_PLACE_KM;

const positionOf = (/** @type {Position} */ { lat, lon }) => ({ lat, lon });

/**
 * What to ask the routing server for, unless it is sure to refuse: the way home of a round trip then
 * takes other roads where there are some, and the motorway is used as the trip will use it.
 *
 * @param {DraftWay} way
 */
export function draftRequest({ places, isRoundTrip }) {
  const along = kilometresAlong(places.map(({ lat, lon }) => [lat, lon]));
  const km = along[along.length - 1];
  if (km > MAX_CROW_KM) return { refused: /** @type {const} */ ('tooFar'), km };
  const { motorwayKm, curvy } = TRIP_DEFAULTS;
  const stops = (isRoundTrip ? places.slice(0, -1) : places).map(positionOf);
  return { wish: { stops, motorwayKm, curvy, roundTrip: isRoundTrip } };
}

/** The points are a simplified line, a little shorter than the road. @param {DraftRoute} route */
function kmsOf({ points, distanceKm: roadKm }) {
  const along = kilometresAlong(points);
  const lineKm = along[along.length - 1];
  return along.map((km) => (km / lineKm) * roadKm);
}

/** Finds the place so far along the route. @param {DraftRoute} route */
const placeFinder = (route) => placesAlong(outlineOf({ ...route, outline: route.points }));

/**
 * A route in days of equal riding time, each night still in the middle of nowhere.
 *
 * @param {DraftRoute} route @param {{ places: Place[], division: Division }} wish
 * @returns {{ draft: Draft } | { refused: 'noRoad' } | { refused: 'tooLong', days: number }}
 */
export function draftOf(route, { places, division }) {
  const { durationSeconds: seconds, pace } = route;
  // From a place to itself there is nothing to divide.
  if (seconds === 0) return { refused: 'noRoad' };
  const days = 'days' in division ? division.days : daysFor({ seconds, ...division });
  if (days > MAX_DRAFT_DAYS) return { refused: 'tooLong', days };
  const placeAt = placeFinder(route);
  const checkpoints = pace.map(([km, reached]) => ({ pointIndex: 0, km, seconds: reached }));
  const nights = cutDays({ seconds, days }).map((cut) => {
    const km = splitPoint({ checkpoints }, { ridingMinutes: cut / 60 });
    const [lat, lon] = placeAt(km);
    return { km, seconds: cut, place: { name: '', lat, lon } };
  });
  return { draft: { route, kms: kmsOf(route), places, nights } };
}

/** Kilometres east and north of a place, near enough to compare what lies around it. @param {Position} centre */
const around = ({ lat, lon }) => {
  const width = Math.cos((lat * Math.PI) / 180);
  return (/** @type {LatLon} */ point) => ({
    x: (point[1] - lon) * width * KM_PER_DEGREE,
    y: (point[0] - lat) * KM_PER_DEGREE,
  });
};

/** The line of a part of the route, and how far along each of its points is. @param {Draft} draft @param {{ fromKm: number, toKm: number }} part */
function lineOf({ route, kms }, { fromKm, toKm }) {
  const placeAt = placeFinder(route);
  const between = kms.flatMap((km, index) =>
    km > fromKm && km < toKm ? [{ km, point: route.points[index] }] : [],
  );
  return [{ km: fromKm, point: placeAt(fromKm) }, ...between, { km: toKm, point: placeAt(toKm) }];
}

/**
 * How far along the route a part of it is nearest to a place: the first time, if it passes there twice.
 *
 * @param {Draft} draft @param {{ place: Position, fromKm: number, toKm: number }} part
 */
function kmNearest(draft, { place, ...part }) {
  const flatten = around(place);
  const line = lineOf(draft, part).map(({ km, point }) => ({ km, flat: flatten(point) }));
  const away = line
    .slice(1)
    .map(({ flat }, index) =>
      Math.round(distanceToSegment(HERE, line[index].flat, flat) / SAME_PASS_KM),
    );
  const first = away.indexOf(Math.min(...away));
  const [from, to] = [line[first], line[first + 1]];
  return from.km + shareAlongSegment(HERE, from.flat, to.flat) * (to.km - from.km);
}

/** @param {DraftRoute} route @param {number} km */
function secondsAt({ pace, durationSeconds }, km) {
  const next = pace.findIndex(([reached]) => reached > km);
  if (next === -1) return durationSeconds;
  const [[fromKm, fromSeconds], [toKm, toSeconds]] = [pace[next - 1], pace[next]];
  return Math.round(fromSeconds + ((toSeconds - fromSeconds) * (km - fromKm)) / (toKm - fromKm));
}

/** Where the days begin and end: the start, each night, the end. @param {Draft} draft */
const endsOf = ({ route, places, nights }) => [
  { km: 0, seconds: 0, place: places[0] },
  ...nights,
  { km: route.distanceKm, seconds: route.durationSeconds, place: places[places.length - 1] },
];

/** Towards a neighbour no further than a third of the way, so that each day keeps a part of its own. @param {number} gapKm */
const mostMoved = (gapKm) => Math.min(MOST_MOVED_KM, gapKm / 3);

/**
 * A night moved to its town, and the route cut where it passes the town. Where the day would only stand
 * still, as the night beside it is in this town already, it takes the name alone.
 *
 * @param {Draft} draft @param {{ index: number, town: Place }} found
 * @returns {Draft}
 */
export function withTown(draft, { index, town }) {
  const { route, nights } = draft;
  const [before, night, after] = endsOf(draft).slice(index, index + 3);
  const place = placeFrom(town);
  if ([before, after].some((end) => isSamePlace(end.place, town))) {
    const named = { ...night, place: { ...place, ...positionOf(night.place) } };
    return { ...draft, nights: nights.with(index, named) };
  }
  const km = kmNearest(draft, {
    place,
    fromKm: night.km - mostMoved(night.km - before.km),
    toKm: night.km + mostMoved(after.km - night.km),
  });
  return { ...draft, nights: nights.with(index, { km, seconds: secondsAt(route, km), place }) };
}

/** @param {Draft} draft @returns {DraftDay[]} */
export function daysOfDraft(draft) {
  const ends = endsOf(draft);
  return ends.slice(1).map(({ km, seconds, place }, index) => {
    const from = ends[index];
    return {
      place,
      km: km - from.km,
      seconds: seconds - from.seconds,
      points: lineOf(draft, { fromKm: from.km, toKm: km }).map(({ point }) => point),
    };
  });
}

/** How far along the route each wish is, one after the other. @param {Draft} draft */
function wishKms(draft) {
  const toKm = draft.route.distanceKm;
  let fromKm = 0;
  return draft.places.slice(1, -1).map((place) => {
    fromKm = kmNearest(draft, { place, fromKm, toKm });
    return fromKm;
  });
}

/**
 * The days of a draft as `daysFromRides` takes them: each with the wishes it passes as stops, but for
 * one that the rider sleeps at.
 *
 * @param {Draft} draft
 * @returns {import('./tripRides.js').Ride[]}
 */
export function ridesOfDraft(draft) {
  const ends = endsOf(draft);
  const passed = wishKms(draft).map((km) => ends.slice(1).findIndex((end) => km <= end.km));
  return ends.slice(1).map(({ place: to }, day) => {
    const { place: from } = ends[day];
    const stops = draft.places
      .slice(1, -1)
      .filter((wish, index) => passed[index] === day)
      .filter((wish) => ![from, to].some((end) => isSamePlace(end, wish)));
    return { title: '', places: [from, ...stops, to] };
  });
}
