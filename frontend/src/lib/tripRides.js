// @ts-check

import { distanceKm } from './earthDistance.js';
import { cutText } from './format.js';
import { areaOf } from './placeArea.js';
import {
  MAX_DAY_STOPS,
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_ROUTE_DAYS,
  MAX_TRIP_DAYS,
} from './tripLimits.js';

/** @typedef {{ name?: string, lat: number, lon: number, through?: true }} Place */
/** @typedef {{ kind: string } & Record<string, any>} End */
/**
 * @typedef {{
 *   title: string, places: Place[], isRest?: boolean,
 *   settings?: { lineId?: string, motorwayKm?: number, motorwayAt?: string, curvy?: boolean,
 *     avoidTolls?: boolean, avoidFerries?: boolean },
 * }} Ride a day from elsewhere: its start first, one place alone is where it ends
 */
/** @typedef {{ place: Place, end: End }} Reached */
/**
 * @typedef {{ start: Place, reached?: Reached }} Joined the trip the days go into, and where it is
 *   before them, unless that night is still open
 */
/**
 * @typedef {{ kind: 'startsElsewhere' | 'lineStartsElsewhere', dayId: string, km: number }
 *   | { kind: 'stopsToIdeas', dayId: string, count: number }
 *   | { kind: 'pointsLeftOut', dayId: string, kept: number, of: number }} Notice what the rider is told
 */
/** @typedef {{ id: string, name: string, lat: number, lon: number }} Stop */
/** @typedef {{ id: string, title: string, note: string, stops: Stop[], end: End }} Day */

// Nearer than this a day starts where the one before ended, only in another street.
const NEAR_KM = 5;
// The same door: two recordings never start on the same metre.
const SAME_PLACE_KM = 0.25;

const placeOf = (
  /** @type {Place & import('./placeArea.js').Area} */ { name = '', lat, lon, ...found },
) => ({
  name,
  lat,
  lon,
  ...areaOf(found),
});

/** @param {Place} place @param {{ start: Place, reached?: Reached }} known @returns {Reached} */
function endAt(place, { start, reached }) {
  const isHere = (/** @type {Place} */ other) => distanceKm(other, place) <= SAME_PLACE_KM;
  if (isHere(start)) return { place: start, end: { kind: 'start' } };
  if (reached && isHere(reached.place)) return reached;
  return { place, end: { kind: 'place', ...placeOf(place) } };
}

/** An idea has a name, a stop may still wait for one. @param {() => string} newId */
const ideaAt =
  (newId) =>
  (/** @type {Place} */ { name, lat, lon }) => ({
    id: newId(),
    name: name || `${lat}, ${lon}`,
    note: '',
    lat,
    lon,
  });

/** Which places are ahead of the day, and how far off it starts. @param {Place[]} places @param {Reached} [reached] */
function wayFrom(places, reached) {
  if (!reached || places.length === 0) return { ahead: places, gapKm: 0 };
  const [start, ...ahead] = places;
  const km = distanceKm(reached.place, start);
  if (km <= NEAR_KM) {
    const last = ahead.at(-1);
    // A round trip leads back to the hotel the day starts at, not to where the file has its start.
    const isRound = last !== undefined && distanceKm(start, last) <= SAME_PLACE_KM;
    return { ahead: isRound ? ahead.with(-1, reached.place) : ahead, gapKm: 0 };
  }
  // One place alone is where the day ends.
  return { ahead: places, gapKm: places.length > 1 ? km : 0 };
}

/** A line is ridden as it is, so nothing leads to its start. @param {{ dayId: string, gapKm: number, leftOver: number, isLine: boolean }} day @returns {Notice[]} */
const noticesFor = ({ dayId, gapKm, leftOver, isLine }) => [
  ...(gapKm > 0
    ? [
        {
          kind: isLine
            ? /** @type {const} */ ('lineStartsElsewhere')
            : /** @type {const} */ ('startsElsewhere'),
          dayId,
          km: Math.round(gapKm),
        },
      ]
    : []),
  ...(leftOver > 0
    ? [{ kind: /** @type {const} */ ('stopsToIdeas'), dayId, count: leftOver }]
    : []),
];

/** @param {Ride} ride @param {{ start: Place, reached?: Reached, newId: () => string }} known */
function dayOf({ title, places, isRest = false, settings = {} }, { start, reached, newId }) {
  const id = newId();
  const { ahead, gapKm } = wayFrom(places, reached);
  const stops = settings.lineId ? [] : ahead.slice(0, -1);
  // Without a place it is not known where a day ends, unless it is a rest.
  const stays = isRest || places.length > 0 ? reached?.place : undefined;
  const last = ahead.at(-1) ?? stays;
  const next = last && endAt(last, { start, reached });
  const tooMany = stops.slice(MAX_DAY_STOPS);
  const isStill = stops.length === 0 && next?.place === reached?.place;
  return {
    day: {
      id,
      title: cutText(title, MAX_NAME_LENGTH),
      note: title.length > MAX_NAME_LENGTH ? cutText(title, MAX_NOTE_LENGTH) : '',
      stops: stops.slice(0, MAX_DAY_STOPS).map(({ through, ...place }) => ({
        id: newId(),
        ...placeOf(place),
        ...(through && { through }),
      })),
      end: next?.end ?? { kind: 'open' },
      ...settings,
    },
    next,
    ideas: tooMany.map(ideaAt(newId)),
    notices: noticesFor({
      dayId: id,
      gapKm,
      leftOver: tooMany.length,
      isLine: Boolean(settings.lineId),
    }),
    hasRoute: Boolean(settings.lineId || (reached && next && !isStill)),
  };
}

/**
 * Days of a trip out of days from elsewhere, each starting where the one before ended. A start more
 * than 5 km from there becomes the first stop, and the rider is told.
 *
 * @param {Ride[]} rides
 * @param {{ newId: () => string, joined?: Joined }} context without `joined` the first place is the
 *   start of a new trip
 * @returns {{ start: Place, days: Day[], ideas: object[], notices: Notice[] }
 *   | { refused: 'noPlace' | 'tooManyDays' }} `ideas` are stops a day has no room for
 */
export function daysFromRides(rides, { newId, joined }) {
  const first = rides[0]?.places[0];
  const start = joined?.start ?? (first && placeOf(first));
  if (!start || rides.length === 0) return { refused: 'noPlace' };
  if (rides.length > MAX_TRIP_DAYS) return { refused: 'tooManyDays' };
  /** @type {Reached | undefined} */
  let reached = joined ? joined.reached : endAt(start, { start });
  const read = [];
  for (const ride of rides) {
    const day = dayOf(ride, { start, reached, newId });
    reached = day.next;
    read.push(day);
  }
  if (read.filter(({ hasRoute }) => hasRoute).length > MAX_ROUTE_DAYS) {
    return { refused: 'tooManyDays' };
  }
  return {
    start,
    days: read.map(({ day }) => day),
    ideas: read.flatMap(({ ideas }) => ideas),
    notices: read.flatMap(({ notices }) => notices),
  };
}
