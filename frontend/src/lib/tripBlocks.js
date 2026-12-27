// @ts-check

import { areaOf } from './placeArea.js';
import { inheritedSettings, nightRuns, restDayIds, runDayIds } from './tripDays.js';
import { dayAfter, variantOf } from './tripDayOperations.js';
import { proposed } from './tripOperations.js';
import { hasId } from './tripParts.js';

/** @typedef {import('./tripParts.js').Trip} Trip */
/** @typedef {import('./tripParts.js').Day} Day */
/** @typedef {import('./tripDays.js').Place} Place */
/** @typedef {import('./tripDays.js').Variant} Variant */

// What the rider does to whole days. Each answers an operation for the save queue, or `{ refused }`
// with the reason.

const GONE = { refused: 'gone' };
/** @param {Trip} trip @param {string} dayId */
const dayOf = (trip, dayId) => trip.days.find(({ id }) => id === dayId);

/**
 * The settings of a day, also its title and note. A value that applies anyway is not stored, so the
 * day follows later changes of the trip; `undefined` asks for just that.
 *
 * @param {Trip} trip
 * @param {{ dayId: string, settings: Partial<Omit<Day, 'id'>> }} change
 */
export function setDaySettings(trip, { dayId, settings }) {
  /** @type {Record<string, any>} */
  const inherited = inheritedSettings(trip, dayId);
  const entries = Object.entries(settings);
  const applies = (/** @type {[string, any]} */ [field, value]) =>
    value === undefined || JSON.stringify(value) === JSON.stringify(inherited[field]);
  return proposed(trip, {
    kind: 'changeDay',
    dayId,
    changes: Object.fromEntries(entries.filter((entry) => !applies(entry))),
    unset: entries.filter(applies).map(([field]) => field),
  });
}

/** Keeps everything; the dates close up. @param {Trip} trip @param {{ dayId: string }} day */
export const skipDay = (trip, { dayId }) =>
  proposed(trip, { kind: 'changeDay', dayId, changes: { skipped: true } });

/** @param {Trip} trip @param {{ dayId: string }} day */
export const restoreDay = (trip, { dayId }) =>
  proposed(trip, { kind: 'changeDay', dayId, unset: ['skipped'] });

/** Its stops and its note become ideas. @param {Trip} trip @param {{ dayId: string }} day */
export const removeDay = (trip, { dayId }) =>
  dayOf(trip, dayId) ? proposed(trip, { kind: 'removeDays', dayIds: [dayId] }) : GONE;

/** @param {Trip} trip @param {{ dayId: string, planB?: Variant }} change without one the day has none any more */
export function setPlanB(trip, { dayId, planB }) {
  const day = dayOf(trip, dayId);
  if (!day) return GONE;
  return proposed(trip, { kind: 'setDayVariants', dayId, plan: variantOf(day), planB });
}

/** The stops and settings change places; the end stays. @param {Trip} trip @param {{ dayId: string }} day */
export function swapPlanB(trip, { dayId }) {
  const day = dayOf(trip, dayId);
  if (!day) return GONE;
  const plan = variantOf(day);
  return proposed(trip, {
    kind: 'setDayVariants',
    dayId,
    plan: day.planB ?? plan,
    planB: day.planB && plan,
  });
}

/** `stops` as they were picked from its line. @param {Trip} trip @param {{ dayId: string, stops: import('./tripParts.js').Stop[] }} change */
export const makeMovable = (trip, { dayId, stops }) =>
  proposed(trip, { kind: 'makeMovable', dayId, stops });

/** Only the stops turn: the places it leads from and to stay. @param {Trip} trip @param {{ dayId: string }} day */
export function reverseDay(trip, { dayId }) {
  const day = dayOf(trip, dayId);
  if (!day) return GONE;
  if (day.lineId) return { refused: 'exactLine' };
  const stopIds = day.stops.map(({ id }) => id).toReversed();
  return proposed(trip, { kind: 'orderStops', dayId, stopIds });
}

/** @param {{ id: string, end: Day['end'] }} day @returns {Day} */
const emptyDay = ({ id, end }) => ({ id, title: '', note: '', stops: [], end });

/** @param {Trip} trip @param {{ dayId: string, newDayIds: string[] }} addition behind the last night at this stay */
function addDaysAt(trip, { dayId, newDayIds }) {
  const day = dayOf(trip, dayId);
  if (!day) return GONE;
  return proposed(trip, {
    kind: 'insertDays',
    afterDayId: runDayIds(trip, dayId).at(-1),
    days: newDayIds.map((id) => emptyDay({ id, end: day.end })),
    stays: [],
  });
}

/** One more day behind all others, whose night is still open. @param {Trip} trip @param {{ newDayId: string }} addition */
export const addDay = (trip, { newDayId }) =>
  proposed(trip, {
    kind: 'insertDays',
    afterDayId: trip.days.at(-1)?.id,
    days: [emptyDay({ id: newDayId, end: { kind: 'open' } })],
    stays: [],
  });

/** Takes the last days of rest at this stay out, but none the rider has written something for. @param {Trip} trip @param {{ dayId: string, count: number }} change */
export function takeRestDays(trip, { dayId, count }) {
  const written = trip.days.filter(({ title, note }) => title.trim() || note.trim());
  const dayIds = restDayIds(trip, dayId)
    .filter((id) => !hasId(written, id))
    .toReversed()
    .slice(0, count);
  return proposed(trip, { kind: 'removeDays', dayIds });
}

/**
 * So many days of rest in the run of nights this day belongs to: the stepper of its hotel.
 *
 * @param {Trip} trip
 * @param {{ dayId: string, count: number, newId: () => string }} change
 */
export function setRestDays(trip, { dayId, count, newId }) {
  const missing = count - restDayIds(trip, dayId).length;
  const newDayIds = Array.from({ length: missing }, () => newId());
  return newDayIds.length > 0
    ? addDaysAt(trip, { dayId, newDayIds })
    : takeRestDays(trip, { dayId, count: -missing });
}

/** An empty day at the same stay, which is a loop as soon as it has a stop. @param {Trip} trip @param {{ dayId: string, newDayId: string }} addition */
export const addLoopDay = (trip, { dayId, newDayId }) =>
  addDaysAt(trip, { dayId, newDayIds: [newDayId] });

/** The days as they move together: the nights in a row at one place are one. @param {Trip} trip @returns {Day[][]} */
function blocksOf(trip) {
  const lastIds = new Map(nightRuns(trip).map((run) => [run[0].id, run[run.length - 1].id]));
  /** @type {Day[][]} */
  const blocks = [];
  /** @type {string | undefined} */
  let lastId;
  for (const day of trip.days) {
    if (lastId) blocks[blocks.length - 1].push(day);
    else {
      blocks.push([day]);
      lastId = lastIds.get(day.id);
    }
    if (day.id === lastId) lastId = undefined;
  }
  return blocks;
}

/** Between two blocks: on the way down behind the one the place lies in, on the way up before it. @param {Day[][]} blocks @param {{ from: number, toIndex: number }} move */
function betweenBlocks(blocks, { from, toIndex }) {
  const bounds = [0];
  for (const { length } of blocks) bounds.push(bounds[bounds.length - 1] + length);
  const before = Math.max(...bounds.filter((bound) => bound <= toIndex));
  const behind = Math.min(...bounds.filter((bound) => bound >= toIndex));
  return behind <= from ? before : behind;
}

/** @param {Trip} trip @param {Day[]} days @param {{ dayId: string, end: Day['end'] }[]} [ends] */
const orderedDays = (trip, days, ends = []) =>
  proposed(trip, { kind: 'orderDays', dayIds: days.map(({ id }) => id), ends });

/**
 * Moves a day to a place among the others, counted without what moves. The day a stay is reached
 * takes all nights there along; another day of the stay moves among these, and is refused as
 * `leavesRun` beyond them: moveDayOut says what becomes of it.
 *
 * @param {Trip} trip @param {{ dayId: string, toIndex: number }} move
 */
export function moveDay(trip, { dayId, toIndex }) {
  const day = dayOf(trip, dayId);
  if (!day) return GONE;
  const blocks = blocksOf(trip);
  const block = blocks[blocks.findIndex((days) => days.includes(day))];
  const from = trip.days.indexOf(block[0]);
  if (day !== block[0]) {
    const isWithin = toIndex > from && toIndex < from + block.length;
    if (!isWithin && !day.skipped) return { refused: 'leavesRun' };
    const others = trip.days.filter((other) => other !== day);
    return orderedDays(trip, others.toSpliced(toIndex, 0, day));
  }
  const others = blocks.filter((days) => days !== block);
  const index = betweenBlocks(others, { from, toIndex });
  return orderedDays(trip, others.flat().toSpliced(index, 0, ...block));
}

/**
 * Takes a day out of its nights at a stay: ridden as a loop from where the day before its new place
 * ends, or kept as ideas.
 *
 * @param {Trip} trip @param {{ dayId: string, toIndex: number, as: 'loop' | 'ideas' }} move
 */
export function moveDayOut(trip, { dayId, toIndex, as }) {
  const day = dayOf(trip, dayId);
  if (!day || as === 'ideas') return removeDay(trip, { dayId });
  const others = trip.days.filter((other) => other !== day);
  const before = others.slice(0, toIndex).findLast(({ skipped }) => !skipped);
  const end = before?.end ?? { kind: /** @type {const} */ ('start') };
  return orderedDays(trip, others.toSpliced(toIndex, 0, day), [{ dayId, end }]);
}

/**
 * Two days out of one. The night is at a stop (`at: { stopId }`), at a place on the line before a
 * stop (`{ beforeId, place }`, '' behind the last one), or open (`{ beforeId }`). What comes after it
 * moves to the new day, which ends where the day did.
 *
 * @param {Trip} trip
 * @param {{
 *   dayId: string, at: { stopId?: string, beforeId?: string, place?: Place },
 *   newDayId: string, newStayId: string,
 * }} split
 */
export function splitDay(trip, { dayId, at, newDayId, newStayId }) {
  const day = dayOf(trip, dayId);
  if (!day) return GONE;
  const { stops } = day;
  const { stopId = '', beforeId = '' } = at;
  const night = stops.find(({ id }) => id === stopId);
  const following = stops.findIndex(({ id }) => id === (stopId || beforeId));
  if ((stopId || beforeId) && following === -1) return GONE;
  const moved = following === -1 ? [] : stops.slice(following).filter((stop) => stop !== night);
  const place = night ?? at.place;
  const stay = place && {
    id: newStayId,
    name: place.name,
    address: '',
    lat: place.lat,
    lon: place.lon,
    ...areaOf(place),
    note: '',
    status: 'idea',
  };
  return proposed(trip, {
    kind: 'splitDay',
    dayId,
    movedStopIds: moved.map(({ id }) => id),
    nightStopId: stopId,
    end: stay ? { kind: 'stay', stayId: newStayId } : { kind: 'open' },
    ...(stay && { stay }),
    newDay: { id: newDayId, title: '', note: '' },
  });
}

/** With the next day; the night between is no longer needed. @param {Trip} trip @param {{ dayId: string }} day */
export function joinDays(trip, { dayId }) {
  if (!dayOf(trip, dayId)) return GONE;
  const next = dayAfter(trip, dayId);
  if (!next) return { refused: 'notNeighbours' };
  return proposed(trip, { kind: 'joinDays', dayId, nextDayId: next.id });
}
