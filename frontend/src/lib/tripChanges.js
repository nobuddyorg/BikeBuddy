// @ts-check

import { runDayIds, stayIdOf } from './tripDays.js';
import { proposed } from './tripOperations.js';

/** @typedef {import('./tripParts.js').Trip} Trip */
/** @typedef {import('./tripParts.js').Stop} Stop */
/** @typedef {import('./tripDays.js').Stay} Stay */
/** @typedef {import('./tripDays.js').End} End */
/** @typedef {'run' | 'one'} Scope all nights in a row at this stay, or only this one */

// What the rider does to the trip itself, its stops, ideas and nights. Each answers an operation for
// the save queue, or `{ refused }` with the reason.

/** @param {string} kind @returns {(trip: Trip, values: Record<string, any>) => ReturnType<typeof proposed>} */
const proposing = (kind) => (trip, values) => proposed(trip, { kind, ...values });

/** `{ name }` */
export const rename = proposing('rename');
/** `{ description }` */
export const describeTrip = proposing('describe');
/** `{ date }`, '' for none */
export const setStartDate = proposing('setStartDate');
/** `{ start }` */
export const setStart = proposing('setStart');
/** `{ defaults, unset }`: those that change, and those that are not known any more */
export const setDefaults = proposing('setDefaults');
/** `{ calendarSequence }` */
export const setCalendarSequence = proposing('setCalendarSequence');

/** `{ stopId }`: reached */
export const tickStop = proposing('tickStop');
/** `{ stopId }` */
export const untickStop = proposing('untickStop');
/** `{ dayId, stopIds }`: left out on the way, and still planned */
export const skipStops = proposing('skipStops');
/** `{ dayId, stopIds }` */
export const putStopsBack = proposing('putStopsBack');
/** `{ dayId, tourIds }`: recorded rides, away from any other day of the trip */
export const addTours = proposing('addTours');
/** `{ tourIds }` */
export const removeTours = proposing('removeTours');
/** `{ dayId, text }`: a line at the end of the day's note */
export const addNote = proposing('addNote');
/** `{ dayId }`, the last day that is ridden */
export const endTrip = proposing('endTrip');

/** `{ idea }` */
export const addIdea = proposing('addIdea');
/** `{ ideaId, changes, unset }` */
export const changeIdea = proposing('changeIdea');
/** `{ ideaId }` */
export const removeIdea = proposing('removeIdea');

/** `{ stopId, changes, unset }` */
export const changeStop = proposing('changeStop');
/** `{ stopId }` */
export const removeStop = proposing('removeStop');
/** `{ stopId }` */
export const stopToIdeas = proposing('stopToIdeas');

/** `{ items }`, each `{ id, text, group }` */
export const addListItems = proposing('addListItems');
/** `{ itemId, changes }` */
export const changeListItem = proposing('changeListItem');
/** `{ itemIds }` */
export const removeListItems = proposing('removeListItems');
/** `{ itemId }` */
export const tickListItem = proposing('tickListItem');
/** `{ itemId }` */
export const untickListItem = proposing('untickListItem');
/** `{ group, name }` */
export const renameListGroup = proposing('renameListGroup');

/** `{ changes, unset }` of `people`, `litresPer100Km` and `pricePerLitre` */
export const setCostSettings = proposing('setCostSettings');
/** `{ cost }` */
export const addCost = proposing('addCost');
/** `{ costId, changes, unset }` */
export const changeCost = proposing('changeCost');
/** `{ costId }` */
export const removeCost = proposing('removeCost');
/** `{ line }` with `stayId` or `isFuel`, and without `paid` where nothing was paid */
export const setPaid = proposing('setPaid');

/** `{ paper }` */
export const addPaper = proposing('addPaper');
/** `{ paperId, changes }` */
export const changePaper = proposing('changePaper');
/** `{ paperId }` */
export const removePaper = proposing('removePaper');

/** The stop that will follow at this place, '' for none. @param {Trip} trip @param {{ dayId: string, index: number, movedId: string }} place */
function followingId(trip, { dayId, index, movedId }) {
  const stops = trip.days.flatMap((day) => (day.id === dayId ? day.stops : []));
  return stops.filter(({ id }) => id !== movedId)[index]?.id ?? '';
}

/** @param {Trip} trip @param {{ dayId: string, stop: Stop, index: number }} addition */
export const insertStop = (trip, { dayId, stop, index }) =>
  proposed(trip, {
    kind: 'insertStop',
    dayId,
    stop,
    beforeId: followingId(trip, { dayId, index, movedId: stop.id }),
  });

/** `index` counts without the stop itself. @param {Trip} trip @param {{ stopId: string, toDayId: string, index: number }} move */
export const moveStop = (trip, { stopId, toDayId, index }) =>
  proposed(trip, {
    kind: 'moveStop',
    stopId,
    toDayId,
    beforeId: followingId(trip, { dayId: toDayId, index, movedId: stopId }),
  });

/** @param {Trip} trip @param {{ ideaId: string, dayId: string, index: number }} move */
export const ideaToStop = (trip, { ideaId, dayId, index }) =>
  proposed(trip, {
    kind: 'ideaToStop',
    ideaId,
    dayId,
    beforeId: followingId(trip, { dayId, index, movedId: ideaId }),
  });

/** @param {Trip} trip @param {{ dayId: string, scope: Scope }} nights */
const nightsOf = (trip, { dayId, scope }) => (scope === 'run' ? runDayIds(trip, dayId) : [dayId]);

/**
 * Sleeps at another stay, one of the trip or a new one. A booking nobody needs then is still to
 * cancel, an idea stays as an alternative.
 *
 * @param {Trip} trip @param {{ dayId: string, stay: Stay, scope: Scope }} night
 */
export const setNight = (trip, { stay, ...night }) =>
  proposed(trip, {
    kind: 'setNight',
    dayIds: nightsOf(trip, night),
    end: { kind: 'stay', stayId: stay.id },
    stay,
  });

/** Ends a day elsewhere than at a stay: at a place, back at the start, or open. @param {Trip} trip @param {{ dayId: string, end: End, scope: Scope }} night */
export const setEnd = (trip, { end, ...night }) =>
  proposed(trip, { kind: 'setNight', dayIds: nightsOf(trip, night), end });

/** `{ stay }`, also with `alternativeTo` */
export const addStay = proposing('addStay');
/** `{ stayId }`, refused as `sleptAt` */
export const removeStay = proposing('removeStay');

/**
 * A booking keeps its address: moved elsewhere, all its nights are at a new stay.
 *
 * @param {Trip} trip
 * @param {{ stayId: string, changes: Partial<Stay>, unset?: string[], newStayId: string }} edit
 */
export function editStay(trip, { stayId, changes, unset, newStayId }) {
  const stay = trip.stays.find(({ id }) => id === stayId);
  const place = { lat: stay?.lat, lon: stay?.lon, ...changes };
  const isMoved = place.lat !== stay?.lat || place.lon !== stay?.lon;
  const dayIds = trip.days.filter((day) => stayIdOf(day) === stayId).map(({ id }) => id);
  if (stay?.status !== 'booked' || !isMoved || dayIds.length === 0) {
    return proposed(trip, { kind: 'changeStay', stayId, changes, ...(unset && { unset }) });
  }
  return proposed(trip, {
    kind: 'setNight',
    dayIds,
    end: { kind: 'stay', stayId: newStayId },
    stay: { name: '', address: '', note: '', ...changes, id: newStayId, status: 'idea' },
  });
}

/** Changes places with the stay it is an alternative to. @param {Trip} trip @param {{ stayId: string }} choice */
export function chooseAlternative(trip, { stayId }) {
  const insteadOf = trip.stays.find(({ id }) => id === stayId)?.alternativeTo;
  // Without one it is the stay itself, for which nothing changes.
  return proposed(trip, { kind: 'chooseAlternative', stayId, insteadOf: insteadOf ?? stayId });
}
