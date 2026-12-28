// @ts-check

import { activeDays, routedDays } from './tripDays.js';
import {
  MAX_AVOIDED,
  MAX_COST_LINES,
  MAX_DAY_STOPS,
  MAX_DAY_TOURS,
  MAX_LIST_ITEMS,
  MAX_NOTE_LENGTH,
  MAX_PAPERS,
  MAX_ROUTE_DAYS,
  MAX_TRIP_CHARACTERS,
  MAX_TRIP_DAYS,
  MAX_TRIP_IDEAS,
  MAX_TRIP_STAYS,
} from './tripLimits.js';
import { EMPTY_HELPERS, HELPER_OPERATIONS } from './tripHelperOperations.js';
import { changed, holdsId, without } from './tripParts.js';
import { ROAD_OPERATIONS, withoutStrayMarks } from './tripRoadOperations.js';
import { DAY_OPERATIONS } from './tripDayOperations.js';
import { STAY_OPERATIONS } from './tripStayOperations.js';
import { STOP_OPERATIONS } from './tripStopOperations.js';

/** @typedef {import('./tripParts.js').Trip} Trip */
/** @typedef {import('./tripParts.js').Day} Day */
/** @typedef {import('./tripParts.js').Rule} Rule */
/** @typedef {import('./tripParts.js').Operation} Operation */
/** @typedef {import('./tripDays.js').Place} Place */
/** @typedef {import('./tripDays.js').Variant} Variant */
/** @typedef {{ refused: string }} Refusal */

export const TRIP_DEFAULTS = {
  departMinute: 9 * 60,
  breakMinutes: 20,
  motorwayKm: 20,
  curvy: false,
  longDayHours: 7,
};
const BODY_FIELDS = [
  ...['kind', 'name', 'description', 'startDate', 'start', 'defaults'],
  ...['days', 'stays', 'ideas', 'calendarSequence', 'list', 'costs', 'papers'],
  ...['cover', 'archived'],
];
/** Where it is listed, and its picture there: no change of the trip itself, so Undo leaves them. */
export const CARD_FIELDS = ['cover', 'archived'];
const TEXT_FIELDS = [
  ...['name', 'title', 'description', 'note', 'address', 'phone', 'website'],
  ...['text', 'group', 'url'],
];
/** What a line that is kept exactly leaves no room for. */
const ROUTE_FIELDS = [
  ...['transfer', 'curvy', 'motorwayKm', 'motorwayAt'],
  ...['avoid', 'avoidTolls', 'avoidFerries'],
];

/** @param {{ id: string, name: string, start: Place, startDate?: string, firstDayId: string }} trip */
export const newTrip = ({ id, name, start, startDate, firstDayId }) => ({
  id,
  kind: 'trip',
  name,
  description: '',
  ...(startDate && { startDate }),
  start,
  defaults: TRIP_DEFAULTS,
  days: [
    {
      id: firstDayId,
      title: '',
      note: '',
      stops: [],
      end: { kind: /** @type {const} */ ('open') },
    },
  ],
  stays: [],
  ideas: [],
  calendarSequence: 0,
});

/** What a save sends of it: the rest is the API's own. @param {Trip} trip @returns {Trip} */
export const tripBody = (trip) =>
  /** @type {any} */ (
    Object.fromEntries(Object.entries(trip).filter(([field]) => BODY_FIELDS.includes(field)))
  );

/** @param {Trip} trip */
function charactersOf(trip) {
  let count = 0;
  JSON.stringify(tripBody(trip), (field, value) => {
    if (TEXT_FIELDS.includes(field)) count += value.length;
    return value;
  });
  return count;
}

/** @param {(day: Day) => boolean} isWrong @returns {(trip: Trip) => boolean} */
const onAnyDay = (isWrong) => (trip) => trip.days.some(isWrong);
/** @param {Day} day @returns {Variant[]} */
const variantsOf = (day) => [day, ...(day.planB ? [day.planB] : [])];

// What the API would refuse, so no save ever gets stuck on it.
/** @type {[string, (trip: Trip) => boolean][]} */
const RULES = [
  ['lastDay', (trip) => activeDays(trip).length === 0],
  ['tooManyDays', ({ days }) => days.length > MAX_TRIP_DAYS],
  ['tooManyDays', (trip) => routedDays(trip).length > MAX_ROUTE_DAYS],
  ['tooManyStays', ({ stays }) => stays.length > MAX_TRIP_STAYS],
  ['tooManyIdeas', ({ ideas }) => ideas.length > MAX_TRIP_IDEAS],
  ['tooManyListItems', ({ list }) => (list?.length ?? 0) > MAX_LIST_ITEMS],
  ['tooManyCosts', ({ costs }) => (costs?.lines.length ?? 0) > MAX_COST_LINES],
  ['tooManyPapers', ({ papers }) => (papers?.length ?? 0) > MAX_PAPERS],
  [
    'exactLine',
    onAnyDay((day) =>
      Boolean(day.lineId && (day.stops.length > 0 || ROUTE_FIELDS.some((field) => field in day))),
    ),
  ],
  [
    'tooManyStops',
    onAnyDay((day) => variantsOf(day).some(({ stops }) => stops.length > MAX_DAY_STOPS)),
  ],
  ['tooManyTours', onAnyDay(({ tourIds = [] }) => tourIds.length > MAX_DAY_TOURS)],
  [
    'tooManyAvoided',
    onAnyDay((day) => variantsOf(day).some(({ avoid }) => (avoid?.length ?? 0) > MAX_AVOIDED)),
  ],
  [
    'noteTooLong',
    ({ days, stays, ideas }) =>
      [...days, ...stays, ...ideas].some(({ note }) => note.length > MAX_NOTE_LENGTH),
  ],
  [
    'noName',
    (trip) => [trip, ...trip.ideas, ...(trip.papers ?? [])].some(({ name }) => !name.trim()),
  ],
  ['noText', ({ list = [] }) => list.some(({ text }) => !text.trim())],
  ['tooMuchText', (trip) => charactersOf(trip) > MAX_TRIP_CHARACTERS],
];
// A trip that breaks a rule already can still be changed, or it could never be put right.
/** @param {Trip} before @param {Trip} after */
const newlyBroken = (before, after) =>
  RULES.find(([, isBroken]) => isBroken(after) && !isBroken(before))?.[0] ?? '';

/** The helpers this trip has, with nothing in them. @param {Trip} trip */
const emptiedHelpers = (trip) =>
  Object.fromEntries(Object.entries(EMPTY_HELPERS).filter(([field]) => field in trip));

/** @type {Record<string, Rule>} */
const TRIP_OPERATIONS = {
  /** `{ name }` */
  rename: { change: (trip, { name }) => ({ ...trip, name }) },

  /** `{ description }` */
  describe: { change: (trip, { description }) => ({ ...trip, description }) },

  /** `{ date }`, '' for none: the dates of the days follow */
  setStartDate: {
    change: (trip, { date }) =>
      date ? { ...trip, startDate: date } : without(trip, ['startDate']),
  },

  /** `{ start }` */
  setStart: { change: (trip, { start }) => ({ ...trip, start }) },

  /** `{ defaults, unset }`: those that change, and those that are not known any more */
  setDefaults: {
    change: (trip, { defaults, unset }) => ({
      ...trip,
      defaults: changed(trip.defaults, { changes: defaults, unset }),
    }),
  },

  /** `{ calendarSequence }`: calendars ignore an entry with a lower number than theirs */
  setCalendarSequence: {
    change: (trip, { calendarSequence }) => ({
      ...trip,
      calendarSequence: Math.max(trip.calendarSequence, calendarSequence),
    }),
  },

  /** `{ archived }` */
  archive: { change: (trip, { archived }) => ({ ...trip, archived }) },

  /** `{ tourId, imageId }`: a photo of one of its rides */
  chooseCover: {
    obstacle: ({ days }, { tourId }) =>
      days.some(({ tourIds }) => tourIds?.includes(tourId)) ? '' : 'gone',
    change: (trip, { tourId, imageId }) => ({ ...trip, cover: { tourId, imageId } }),
  },

  /** `{ trip, loadedRevision }`: the trip as it was, unless another device has changed it since */
  restore: {
    obstacle: (/** @type {any} */ { revision }, { loadedRevision }) =>
      revision === loadedRevision ? '' : 'changedElsewhere',
    change: (document, { trip }) => ({
      ...without(
        document,
        BODY_FIELDS.filter((field) => !CARD_FIELDS.includes(field)),
      ),
      ...emptiedHelpers(document),
      ...without(trip, CARD_FIELDS),
      calendarSequence: Math.max(document.calendarSequence, trip.calendarSequence),
    }),
  },
};

// Each names its target and never a step, so it also fits what another device made of the trip since;
// one that is applied twice changes nothing the second time.
/** @type {Record<string, Rule>} */
const OPERATIONS = {
  ...TRIP_OPERATIONS,
  ...STOP_OPERATIONS,
  ...STAY_OPERATIONS,
  ...DAY_OPERATIONS,
  ...ROAD_OPERATIONS,
  ...HELPER_OPERATIONS,
};

/** @param {Trip} trip @param {Operation} operation @returns {{ trip: Trip, refused: string }} */
function attempt(trip, operation) {
  const { obstacle, change } = OPERATIONS[operation.kind];
  const refused = obstacle?.(trip, operation) ?? '';
  if (refused) return { trip, refused };
  const next = withoutStrayMarks(change(trip, operation));
  const broken = newlyBroken(trip, next);
  return broken ? { trip, refused: broken } : { trip: next, refused: '' };
}

/**
 * What a trip becomes, with whatever else the document holds, for createSaveQueue. What is not
 * possible is skipped and answered: what it is about is gone, or there is no room for more.
 *
 * @template {Trip} T
 * @param {T} trip
 * @param {Operation[]} operations
 * @returns {{ document: T, skipped: Operation[] }}
 */
export function applyOperations(trip, operations) {
  /** @type {Operation[]} */
  const skipped = [];
  /** @type {any} */
  let document = trip;
  for (const operation of operations) {
    const attempted = attempt(document, operation);
    document = attempted.trip;
    if (attempted.refused) skipped.push(operation);
  }
  return { document, skipped };
}

/** The order of fields says nothing. @param {string} _field @param {any} value */
const sorted = (_field, value) =>
  value?.constructor === Object ? Object.fromEntries(Object.entries(value).sort()) : value;
/** @param {Trip} one @param {Trip} other */
const isSame = (one, other) => JSON.stringify(one, sorted) === JSON.stringify(other, sorted);

/** What is gone already needs no removing, so only here it is a reason to refuse. */
const NAMED = ['stopId', 'ideaId', 'stayId'];

/**
 * The operation if it would change this trip, else why not. An operation that is answered is never
 * skipped on the same trip.
 *
 * @param {Trip} trip
 * @param {Operation} operation
 * @returns {Operation | Refusal}
 */
export function proposed(trip, operation) {
  const names = NAMED.flatMap((field) => operation[field] ?? []);
  if (names.some((id) => !holdsId(trip, id))) return { refused: 'gone' };
  const { trip: next, refused } = attempt(trip, operation);
  if (refused) return { refused };
  return isSame(trip, next) ? { refused: 'nothingToDo' } : operation;
}
