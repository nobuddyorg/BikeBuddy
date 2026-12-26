// @ts-check

import {
  allStops,
  asIdea,
  changed,
  changedAt,
  dayGone,
  goneIf,
  hasId,
  holdsId,
  inOrder,
  joinedNotes,
  placedBefore,
  withAllStops,
  withDay,
  withoutId,
} from './tripParts.js';

/** @typedef {import('./tripParts.js').Trip} Trip */
/** @typedef {import('./tripParts.js').Stop} Stop */
/** @typedef {import('./tripParts.js').Rule} Rule */

const mainStops = (/** @type {Trip} */ { days }) => days.flatMap(({ stops }) => stops);
const everyStop = (/** @type {Trip} */ { days }) => days.flatMap(allStops);
/** @param {Trip} trip @param {string} stopId */
const withoutStop = (trip, stopId) => withAllStops(trip, (stops) => withoutId(stops, stopId));
/** @param {{ id: string }[]} items @param {string} id @returns {any} */
const byId = (items, id) => items.find((item) => item.id === id);

/** @param {Trip} trip @param {{ stop: Stop, dayId: string, beforeId: string }} place */
const placeStop = (trip, { stop, dayId, beforeId }) =>
  withDay(withoutStop(trip, stop.id), dayId, (day) => ({
    ...day,
    stops: placedBefore(day.stops, stop, beforeId),
  }));

/** A stop has no note, so that of the idea goes to its day. @type {Rule} */
const ideaToStop = {
  obstacle(trip, { ideaId, dayId }) {
    const found = byId([...trip.ideas, ...mainStops(trip)], ideaId);
    if (!found) return 'gone';
    if (found.lat === undefined) return 'noPlace';
    return dayGone(trip, { dayId });
  },
  change(trip, { ideaId, dayId, beforeId }) {
    const idea = byId(trip.ideas, ideaId);
    if (!idea) return placeStop(trip, { stop: byId(mainStops(trip), ideaId), dayId, beforeId });
    const { id, name, note, lat, lon } = idea;
    const ideas = withoutId(trip.ideas, ideaId);
    const placed = placeStop({ ...trip, ideas }, { stop: { id, name, lat, lon }, dayId, beforeId });
    const kept = note.trim() && `${name}: ${note}`;
    return withDay(placed, dayId, (day) => ({ ...day, note: joinedNotes([day.note, kept]) }));
  },
};

/** @type {Record<string, Rule>} */
export const STOP_OPERATIONS = {
  /** `{ dayId, stop, beforeId }`, last with '' */
  insertStop: {
    obstacle: dayGone,
    change: (trip, { stop, ...place }) =>
      holdsId(trip, stop.id) ? trip : placeStop(trip, { stop, ...place }),
  },

  /** `{ stopId, toDayId, beforeId }`, also within its day */
  moveStop: {
    obstacle: (trip, { stopId, toDayId }) =>
      goneIf(!hasId(mainStops(trip), stopId) || !hasId(trip.days, toDayId)),
    change: (trip, { stopId, toDayId, beforeId }) =>
      placeStop(trip, { stop: byId(mainStops(trip), stopId), dayId: toDayId, beforeId }),
  },

  /** `{ stopId, changes, unset }` */
  changeStop: {
    obstacle: (trip, { stopId }) => goneIf(!hasId(everyStop(trip), stopId)),
    change: (trip, { stopId, ...change }) =>
      withAllStops(trip, (stops) => changedAt(stops, stopId, (stop) => changed(stop, change))),
  },

  /** `{ stopId }` */
  removeStop: { change: (trip, { stopId }) => withoutStop(trip, stopId) },

  /** `{ dayId, stopIds }` in the order to come; what another device added goes last */
  orderStops: {
    obstacle: dayGone,
    change: (trip, { dayId, stopIds }) =>
      withDay(trip, dayId, (day) => ({ ...day, stops: inOrder(day.stops, stopIds) })),
  },

  /** `{ stopId }`: the idea keeps the id */
  stopToIdeas: {
    change(trip, { stopId }) {
      const stop = byId(everyStop(trip), stopId);
      if (!stop) return trip;
      return { ...withoutStop(trip, stopId), ideas: [...trip.ideas, asIdea(stop)] };
    },
  },

  /** `{ ideaId, dayId, beforeId }` */
  ideaToStop,

  /** `{ idea }` */
  addIdea: {
    change: (trip, { idea }) =>
      holdsId(trip, idea.id) ? trip : { ...trip, ideas: [...trip.ideas, idea] },
  },

  /** `{ ideaId, changes, unset }` */
  changeIdea: {
    obstacle: (trip, { ideaId }) => goneIf(!hasId(trip.ideas, ideaId)),
    change: (trip, { ideaId, ...change }) => ({
      ...trip,
      ideas: changedAt(trip.ideas, ideaId, (idea) => changed(idea, change)),
    }),
  },

  /** `{ ideaId }` */
  removeIdea: {
    change: (trip, { ideaId }) => ({ ...trip, ideas: withoutId(trip.ideas, ideaId) }),
  },
};
