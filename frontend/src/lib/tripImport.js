// @ts-check

import { shapeIndexes } from './lineShape.js';
import { daysFromRides } from './tripRides.js';

/** @typedef {import('./tripRides.js').Joined} Joined */
/** @typedef {import('./tripRides.js').Ride} Ride */
/** @typedef {import('./tripRides.js').Place} Place */
/** @typedef {import('./gpxText.js').Track} Track */
/** @typedef {{ newId: () => string, joined?: Joined }} Context */

// What the API stores of a line.
const MAX_LINE_POINTS = 5000;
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
    plans.map(({ name, stops, motorwayKm, curvy, roundTrip }) => ({
      title: name,
      places: roundTrip ? [...stops, stops[0]] : stops,
      // The planner allows a round trip its motorway in both directions.
      settings: { motorwayKm, curvy, ...(roundTrip && { motorwayAt: 'both' }) },
    })),
    context,
  );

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
