// What was ridden beside what was planned: how far the trip is, the figures of a day, and both lines on the
// map, the planned one dotted.
import { formatDay, formatDistance } from '../lib/format.js';
import { riddenHalf, tripProgress } from '../lib/riddenHalf.js';
import { routePointSets } from '../lib/routes.js';
import { dayDates, dayNumbers } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import { announce, TRIP_CHANGED } from './events.js';
import { ridesAmong } from './knownRides.js';
import { askForLines } from './riddenTours.js';
import { state } from './state.js';
import { roadWords } from './tripSentences.js';
import { routes, trip } from './tripStore.js';

const t = i18n.t;

/** Of a day without a line of its own; white on it is readable. */
export const NO_COLOUR = '#64748b';

/** @typedef {import('../lib/riddenHalf.js').RiddenDay} RiddenDay */
/** @typedef {Pick<import('./tripKnown.js').Known, 'trip' | 'routes'>} Known */

/** @type {WeakMap<Known, Map<string, RiddenDay>>} worked out once for all days that are drawn */
const byKnown = new WeakMap();

/** @param {Known} known @returns {Map<string, RiddenDay>} by day, for those with a ride */
function riddenDays(known) {
  if (!byKnown.has(known)) {
    const ridden = riddenHalf({ ...known, tours: state.tours });
    byKnown.set(known, new Map(ridden.map((day) => [day.dayId, day])));
  }
  return byKnown.get(known);
}

const toursOf = ({ tourIds }) =>
  tourIds.map((tourId) => state.tours.find(({ id }) => id === tourId));

/** The rides of a day that are still among the rider's. @param {Known} known @param {string} dayId */
export function ridesOf(known, dayId) {
  const ridden = riddenDays(known).get(dayId);
  return ridden ? toursOf(ridden) : [];
}

/** "Planned 212 km, ridden 231 km", or only how far on a day of rest; '' before a day is ridden. @param {Known} known @param {string} dayId */
export function riddenText(known, dayId) {
  const ridden = riddenDays(known).get(dayId);
  if (!ridden) return '';
  if (ridden.plannedKm > 0) return roadWords().plannedAndRidden(ridden);
  return formatDistance(ridden.riddenKm, i18n.intlLocale());
}

const lineOf = (ridden) => routePointSets(toursOf(ridden)).filter(({ length }) => length > 1);

/** A day of rest has no line of its own but what was ridden. */
function createRestLine({ dayId, riddenKm }, parts) {
  const locale = i18n.intlLocale();
  const { title } = trip().days.find(({ id }) => id === dayId);
  return {
    id: dayId,
    number: dayNumbers(trip()).get(dayId),
    colour: NO_COLOUR,
    dashed: false,
    parts,
    label: title || t('trip.restDay', { count: 1 }),
    meta: [formatDay(dayDates(trip()).get(dayId), locale), formatDistance(riddenKm, locale)].join(
      ' · ',
    ),
  };
}

/**
 * The lines of the days with what was ridden, for showLines.
 *
 * @param {import('./lineSelection.js').MapLine[]} lines of the plan @returns {import('./lineSelection.js').MapLine[]}
 */
export function withRides(lines) {
  const ridden = [...riddenDays({ trip: trip(), routes: routes() }).values()]
    .map((day) => ({ day, parts: lineOf(day) }))
    .filter(({ parts }) => parts.length > 0);
  const partsByDay = new Map(ridden.map(({ day, parts }) => [day.dayId, parts]));
  const planned = new Set(lines.map(({ id }) => id));
  return [
    ...lines.map((line) =>
      partsByDay.has(line.id) ? { ...line, ridden: partsByDay.get(line.id) } : line,
    ),
    ...ridden
      .filter(({ day }) => !planned.has(day.dayId))
      .map(({ day, parts }) => createRestLine(day, parts)),
  ];
}

/** @param {import('../lib/tripDays.js').Day} day */
export const isRidden = ({ tourIds = [] }) =>
  ridesAmong(tourIds).some(({ id }) => tourIds.includes(id));

/** How far the open trip is ridden. @param {Known} known */
export const progressOf = (known) =>
  tripProgress({
    trip: known.trip,
    tours: ridesAmong(known.trip.days.flatMap(({ tourIds = [] }) => tourIds)),
  });

/** Called on each drawing of the open trip: a phone has to ask for what was ridden first. @param {Known} known */
export async function fetchRidden(known) {
  const tours = [...riddenDays(known).values()].flatMap(toursOf);
  if (await askForLines(tours)) announce(TRIP_CHANGED);
}
