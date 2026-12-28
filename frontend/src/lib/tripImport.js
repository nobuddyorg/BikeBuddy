// @ts-check

import { shapeIndexes } from './lineShape.js';
import { activeDays } from './tripDays.js';
import { MAX_LINE_POINTS } from './tripLimits.js';
import { hotelAtTheEnd } from './tripHotels.js';
import { endPlace } from './tripNames.js';
import { proposed } from './tripOperations.js';
import { daysFromRides } from './tripRides.js';

/** @typedef {import('./tripRides.js').Joined} Joined */
/** @typedef {import('./tripRides.js').Ride} Ride */
/** @typedef {import('./tripRides.js').Place} Place */
/** @typedef {import('./gpxText.js').Track} Track */
/** @typedef {{ newId: () => string, joined?: Joined }} Context */

// A start, an end and one stop less than a day holds: its place is for a start that lies elsewhere.
const MOST_TRACK_PLACES = 9;

/**
 * Saved plans as days, in their order.
 *
 * @param {import('./plans.js').Plan[]} plans
 * @param {Context} context
 */
export const daysFromPlans = (plans, context) =>
  daysFromRides(
    plans.map(({ name, stops, motorwayKm, curvy, roundTrip, avoidTolls, avoidFerries }) => ({
      title: name,
      places: roundTrip ? [...stops, stops[0]] : stops,
      // The planner allows a round trip its motorway in both directions.
      settings: {
        motorwayKm,
        curvy,
        ...(roundTrip && { motorwayAt: 'both' }),
        // Where the plan avoids nothing, the trip it goes into has its say.
        ...(avoidTolls && { avoidTolls }),
        ...(avoidFerries && { avoidFerries }),
      },
    })),
    context,
  );

/**
 * A saved plan as one more day at the end of a trip, starting where that is by then.
 *
 * @param {import('./tripDays.js').Trip} trip
 * @param {{ plan: import('./plans.js').Plan, newId: () => string }} addition
 * @returns {{ operations: ReturnType<typeof proposed>[], notices: import('./tripRides.js').Notice[] }}
 *   `operations` one after the other: the hotel where the trip ended, the day, then the ideas of what it has no room for
 */
export function planAsLastDay(trip, { plan, newId }) {
  const { end } = /** @type {import('./tripDays.js').Day} */ (activeDays(trip).at(-1));
  const place = endPlace(trip, end);
  const reached = place && { place, end };
  const { days, ideas, notices } =
    /** @type {Exclude<ReturnType<typeof daysFromPlans>, { refused: string }>} */ (
      daysFromPlans([plan], { newId, joined: { start: trip.start, reached } })
    );
  const afterDayId = trip.days[trip.days.length - 1].id;
  return {
    operations: [
      ...hotelAtTheEnd(trip, newId()),
      proposed(trip, { kind: 'insertDays', afterDayId, days, stays: [] }),
      ...ideas.map((idea) => proposed(trip, { kind: 'addIdea', idea })),
    ],
    notices,
  };
}

/**
 * The days of a text once their places are looked up.
 *
 * @param {{ days: { title: string, places: string[], isRest: boolean }[], places: (Place | undefined)[] }} read
 *   `places` for all names of all days in their order; nothing for one the rider left out
 * @param {Context} context
 */
export function daysFromItinerary({ days, places }, context) {
  const waiting = [...places];
  return daysFromRides(
    days.map(({ title, places: names, isRest }) => ({
      title,
      isRest,
      places: waiting.splice(0, names.length).filter((place) => place !== undefined),
    })),
    context,
  );
}

/** @param {[number, number]} point */
const placeAt = ([lat, lon]) => ({ lat, lon });

/**
 * Tracks as days whose route is calculated anew through a few points of them, which can be moved.
 *
 * @param {Track[]} tracks
 * @param {Context} context
 */
export const movableDaysFromTracks = (tracks, context) =>
  daysFromRides(
    tracks.map(({ name, points }) => ({
      title: name,
      places: shapeIndexes(points, MOST_TRACK_PLACES).map((index) => ({
        ...placeAt(points[index]),
        through: true,
      })),
    })),
    context,
  );

/**
 * Tracks as days that keep their line exactly and are never calculated. Of a line longer than the API
 * stores, the points stay that keep its shape best.
 *
 * @param {Track[]} tracks
 * @param {Context} context
 * @returns {ReturnType<typeof daysFromRides> & { lines?: { lineId: string, points: [number, number][], heights: number[] }[] }}
 *   `lines` to send to the API, one for each day
 */
export function lineDaysFromTracks(tracks, context) {
  const lines = tracks.map(({ points, heights }) => {
    const kept = shapeIndexes(points, MAX_LINE_POINTS);
    return {
      lineId: context.newId(),
      points: kept.map((index) => points[index]),
      heights: heights.length > 0 ? kept.map((index) => heights[index]) : [],
    };
  });
  const read = daysFromRides(
    tracks.map(({ name, points }, index) => ({
      title: name,
      places: [placeAt(points[0]), placeAt(points[points.length - 1])],
      settings: { lineId: lines[index].lineId },
    })),
    context,
  );
  if ('refused' in read) return read;
  const shortened = read.days.flatMap(({ id }, index) => {
    const [kept, of] = [lines[index].points.length, tracks[index].points.length];
    return kept < of ? [{ kind: /** @type {const} */ ('pointsLeftOut'), dayId: id, kept, of }] : [];
  });
  return { ...read, notices: [...read.notices, ...shortened], lines };
}
