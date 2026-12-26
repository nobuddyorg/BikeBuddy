// @ts-check

import { activeDays } from './tripDays.js';
import { allStops, dayGone, goneIf, hasId, joinedNotes, withDay, without } from './tripParts.js';

/** @typedef {import('./tripParts.js').Trip} Trip */
/** @typedef {import('./tripParts.js').Day} Day */
/** @typedef {import('./tripParts.js').Rule} Rule */
/** @typedef {'tourIds' | 'done' | 'skippedStops'} RoadField */

// What happens to a trip while it is ridden: ticks, stops left out, rides, a note, an early end. None of
// it changes what was planned, nor a line.

/** What a day holds only once it is ridden: a copy of it, or a file for someone else, begins anew. */
export const ROAD_FIELDS = /** @type {RoadField[]} */ (['tourIds', 'done', 'skippedStops']);

/** An empty list is no field at all, so that one state is not written in two ways. @param {Day} day @param {Partial<Record<RoadField, string[]>>} lists @returns {Day} */
function withLists(day, lists) {
  const filled = Object.entries(lists).filter(([, ids]) => ids.length > 0);
  return { ...without(day, Object.keys(lists)), ...Object.fromEntries(filled) };
}

/** @param {string[]} ids @param {string[]} added */
const including = (ids, added) => [...new Set([...ids, ...added])];
/** @param {string[]} ids @param {string[]} removed */
const excluding = (ids, removed) => ids.filter((id) => !removed.includes(id));

/** A stop is ticked, left out, or neither. @param {Day} day @param {(marks: { done: string[], skippedStops: string[] }) => { done: string[], skippedStops: string[] }} change */
const remarked = (day, change) =>
  withLists(day, change({ done: day.done ?? [], skippedStops: day.skippedStops ?? [] }));

/** @param {Trip} trip @param {{ stopId: string }} operation */
const stopGone = ({ days }, { stopId }) => goneIf(!hasId(days.flatMap(allStops), stopId));

/** Another device may have moved the stop to another day since. @param {Trip} trip @param {string} stopId @param {Parameters<typeof remarked>[1]} change */
const remarkedStop = (trip, stopId, change) => ({
  ...trip,
  days: trip.days.map((day) => (hasId(allStops(day), stopId) ? remarked(day, change) : day)),
});

/** Without marks at stops that are gone, in the ideas or on another day by now. @param {Trip} trip @returns {Trip} */
export const withoutStrayMarks = (trip) => ({
  ...trip,
  days: trip.days.map((day) => {
    const ofDay = (/** @type {string[]} */ ids) => ids.filter((id) => hasId(allStops(day), id));
    return remarked(day, ({ done, skippedStops }) => ({
      done: ofDay(done),
      skippedStops: ofDay(skippedStops),
    }));
  }),
});

/** What two days that become one have of all this. @param {Day} day @param {Day} next @returns {Partial<Day>} */
export const joinedRoadFields = (day, next) =>
  Object.fromEntries(
    ROAD_FIELDS.map((field) => [field, [...(day[field] ?? []), ...(next[field] ?? [])]]).filter(
      ([, ids]) => ids.length > 0,
    ),
  );

/** @param {Day} day @param {string[]} tourIds */
const withoutTours = (day, tourIds) =>
  withLists(day, { tourIds: excluding(day.tourIds ?? [], tourIds) });

/** @param {string} note @param {string} text */
const holdsText = (note, text) => `\n${note}\n`.includes(`\n${text}\n`);

/** @type {Record<string, Rule>} */
export const ROAD_OPERATIONS = {
  /** `{ stopId }`: reached, also where it was left out before */
  tickStop: {
    obstacle: stopGone,
    change: (trip, { stopId }) =>
      remarkedStop(trip, stopId, ({ done, skippedStops }) => ({
        done: including(done, [stopId]),
        skippedStops: excluding(skippedStops, [stopId]),
      })),
  },

  /** `{ stopId }` */
  untickStop: {
    obstacle: stopGone,
    change: (trip, { stopId }) =>
      remarkedStop(trip, stopId, ({ done, ...marks }) => ({
        ...marks,
        done: excluding(done, [stopId]),
      })),
  },

  /** `{ dayId, stopIds }`, one or all that are left; one that was reached meanwhile stays ticked */
  skipStops: {
    obstacle: dayGone,
    change: (trip, { dayId, stopIds }) =>
      withDay(trip, dayId, (day) =>
        remarked(day, ({ done, skippedStops }) => ({
          done,
          skippedStops: including(skippedStops, excluding(stopIds, done)),
        })),
      ),
  },

  /** `{ dayId, stopIds }` */
  putStopsBack: {
    obstacle: dayGone,
    change: (trip, { dayId, stopIds }) =>
      withDay(trip, dayId, (day) =>
        remarked(day, ({ done, skippedStops }) => ({
          done,
          skippedStops: excluding(skippedStops, stopIds),
        })),
      ),
  },

  /** `{ dayId, tourIds }`, away from any other day */
  addTours: {
    obstacle: dayGone,
    change: (trip, { dayId, tourIds }) => ({
      ...trip,
      days: trip.days.map((day) => {
        if (day.id === dayId)
          return withLists(day, { tourIds: including(day.tourIds ?? [], tourIds) });
        return withoutTours(day, tourIds);
      }),
    }),
  },

  /** `{ tourIds }`: the rides themselves stay in the rider's list */
  removeTours: {
    change: (trip, { tourIds }) => ({
      ...trip,
      days: trip.days.map((day) => withoutTours(day, tourIds)),
    }),
  },

  /** `{ dayId, text }`: a line at the end of the day's note, once */
  addNote: {
    obstacle: dayGone,
    change: (trip, { dayId, text }) =>
      withDay(trip, dayId, (day) =>
        holdsText(day.note, text) ? day : { ...day, note: joinedNotes([day.note, text]) },
      ),
  },

  /** `{ dayId }`, the last day that is ridden: the later ones are skipped, and keep all they have */
  endTrip: {
    obstacle: (trip, { dayId }) => goneIf(!hasId(activeDays(trip), dayId)),
    change(trip, { dayId }) {
      const last = trip.days.findIndex(({ id }) => id === dayId);
      return {
        ...trip,
        days: trip.days.map((day, index) => (index > last ? { ...day, skipped: true } : day)),
      };
    },
  },
};
