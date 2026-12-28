// What belongs to the selected day, inside its card: note, times and places, what is particular about its
// route, plan B and its roads.
import { formatElevation } from '../lib/format.js';
import { avoidedOn, dayNumbers, inheritedSettings } from '../lib/tripDays.js';
import { endPlace } from '../lib/tripNames.js';
import { fuelNotes } from './fuelLine.js';
import { holidayNotes } from './holidayNote.js';
import * as i18n from './i18n.js';
import { closureNotes } from './tripClosures.js';
import { dayAdvice } from './tripDayAdvice.js';
import { weatherAt, weatherNotes } from './tripDayWeather.js';
import { createGroup, createParagraph, createTextAction } from './tripElements.js';
import { roadSettings } from './tripRoads.js';
import { departRow, placeName, placeRow, stopList } from './tripStopRow.js';

const t = i18n.t;

/** @typedef {import('./tripKnown.js').Known} Known */

const noteOf = ({ note }) => ({
  key: 'note',
  look: note,
  create: () => createParagraph({ className: 'trip-note', text: note }),
});

const dayBefore = (day, { days }) =>
  days.slice(0, days.indexOf(day)).findLast(({ skipped }) => !skipped);

/** The place of a morning is without a name where it is a hotel's. */
function startName({ from, day }, { trip }) {
  if (from.name) return from.name;
  const before = dayBefore(day, trip);
  return placeName({ ...from, ...(before && endPlace(trip, before.end)) });
}

/** A day begins where the one before ends, the first one where the trip does. */
function moveStart(day, trip) {
  const before = dayBefore(day, trip);
  return {
    action: before ? 'move-night' : 'change-start',
    dayId: (before ?? day).id,
    about: t('trip.startOfDay', { number: dayNumbers(trip).get(day.id) }),
  };
}

function placesOf(reading, { known, selection }) {
  const { day, kind } = reading;
  const { trip, schedules } = known;
  const dayId = day.id;
  if (kind === 'rest') return [];
  const { departMinute } = { ...inheritedSettings(trip, dayId), ...day };
  const { arrivals = [] } = schedules.get(dayId) ?? {};
  const end = endPlace(trip, day.end);
  const skyAt = (place, minute) => weatherAt({ dayId, place, minute }, known);
  return [
    departRow({ dayId, departMinute }),
    ...(reading.from.unknown
      ? []
      : [
          placeRow({
            key: 'start',
            name: startName(reading, known),
            minute: departMinute,
            sky: skyAt(reading.from, departMinute),
            move: moveStart(day, trip),
          }),
        ]),
    ...(day.stops.length > 0
      ? [stopList({ day, arrivals, skyAt, selectedStopId: selection.stopId })]
      : []),
    ...(end
      ? [
          placeRow({
            key: 'end',
            name: placeName(end),
            minute: arrivals.at(-1),
            sky: skyAt(end, arrivals.at(-1)),
            move: {
              action: 'move-night',
              dayId,
              about: t('trip.endOfDay', { number: dayNumbers(trip).get(dayId) }),
            },
          }),
        ]
      : []),
  ];
}

const addStop = (dayId) => ({
  key: 'add',
  create: () =>
    createGroup({ className: 'trip-day-actions' }, [
      createTextAction({ action: 'add-stop', ids: { dayId }, label: t('trip.addStop') }),
    ]),
});

/** What the figures do not say: climb, toll, ferry, roads that are not always open. */
function routeNotes({ day }, { trip, routes }) {
  const route = routes.get(day.id)?.route;
  if (!route) return [];
  const { climbMetres, hasToll, hasFerry, hasTimeRestrictions } = route;
  const { avoidTolls, avoidFerries } = avoidedOn(trip, day.id);
  const texts = [
    climbMetres > 0 &&
      t('collection.climb', { height: formatElevation(climbMetres, i18n.intlLocale()) }),
    hasToll && t(avoidTolls ? 'planner.tollNeeded' : 'trip.hasToll'),
    hasFerry && t(avoidFerries ? 'planner.ferryNeeded' : 'trip.hasFerry'),
    hasTimeRestrictions && t('trip.hasTimeRestrictions'),
  ].filter(Boolean);
  if (texts.length === 0) return [];
  const text = texts.join(' · ');
  return [
    {
      key: 'notes',
      look: text,
      create: () => createParagraph({ className: 'trip-day-notes', text }),
    },
  ];
}

const planB = (dayId) => ({
  key: 'planB',
  create: () =>
    createGroup({ className: 'trip-day-actions' }, [
      createTextAction({ action: 'swap-plan-b', ids: { dayId }, label: t('trip.swapPlanB') }),
      createTextAction({ action: 'remove-plan-b', ids: { dayId }, label: t('trip.removePlanB') }),
    ]),
});

const exactLine = (dayId) => ({
  key: 'line',
  create: () =>
    createGroup({ className: 'trip-exact-line' }, [
      createParagraph({ className: '', text: t('trip.exactLine') }),
      createTextAction({ action: 'make-movable', ids: { dayId }, label: t('trip.makeMovable') }),
      createParagraph({ className: 'planner-hint', text: t('trip.makeMovableHint') }),
    ]),
});

/**
 * @param {Parameters<typeof import('./tripDayCard.js').dayCard>[0]} reading
 * @param {{ known: Known, selection: import('./tripSelection.js').Selection }} drawn
 * @returns {Parameters<typeof import('./keyedList.js').showItems>[1]}
 */
export function dayDetails(reading, drawn) {
  const { day, kind } = reading;
  const { known } = drawn;
  return [
    ...(day.note.trim() ? [noteOf(day)] : []),
    ...placesOf(reading, drawn),
    ...weatherNotes(reading, known),
    ...dayAdvice(reading, known),
    ...routeNotes(reading, known),
    ...fuelNotes(reading, known),
    ...holidayNotes(reading, known),
    ...closureNotes(reading, known),
    ...(day.lineId ? [exactLine(day.id)] : [addStop(day.id)]),
    ...(day.planB ? [planB(day.id)] : []),
    ...(day.lineId || kind === 'rest' ? [] : [roadSettings(day, known)]),
  ];
}
