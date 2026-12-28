// @ts-check

import { cutText } from './format.js';
import { activeDays } from './tripDays.js';
import { MAX_NAME_LENGTH } from './tripLimits.js';
import {
  allStops,
  changed,
  dayGone,
  goneIf,
  hasId,
  holdsId,
  ideasOf,
  inOrder,
  joinedNotes,
  newStops,
  withDay,
  without,
  withoutId,
} from './tripParts.js';
import { joinedRoadFields } from './tripRoadOperations.js';
import { listed, settling, stayGone, withStays } from './tripStayOperations.js';

/** @typedef {import('./tripParts.js').Trip} Trip */
/** @typedef {import('./tripParts.js').Day} Day */
/** @typedef {import('./tripParts.js').Stop} Stop */
/** @typedef {import('./tripParts.js').Rule} Rule */
/** @typedef {import('./tripDays.js').Variant} Variant */

const AVOIDED_FIELDS = ['avoid', 'avoidTolls', 'avoidFerries'];
/** What a plan B has of its own; the rest of the day holds for both. */
const VARIANT_FIELDS = ['stops', 'motorwayKm', 'motorwayAt', 'curvy', ...AVOIDED_FIELDS];
/** What a day hands on to the one split off from it; a closed road is somewhere on either. */
const SHARED_FIELDS = [
  ...['breakMinutes', 'curvy', 'transfer', 'optional', 'skipped'],
  ...AVOIDED_FIELDS,
];

/** @param {Record<string, any>} item @param {string[]} fields */
const only = (item, fields) =>
  without(
    item,
    Object.keys(item).filter((field) => !fields.includes(field)),
  );

/** The day without what its plan B would take the place of. @param {Day} day @returns {Variant} */
export const variantOf = (day) => only(day, VARIANT_FIELDS);

/** @param {Trip} trip @param {string} dayId @returns {any} */
const dayOf = (trip, dayId) => trip.days.find(({ id }) => id === dayId);

const asName = (/** @type {string} */ text) => cutText(text.trim(), MAX_NAME_LENGTH);

/** @param {Day} day */
const ideasOfDay = (day) => [
  ...(day.note.trim()
    ? [{ id: day.id, name: asName(day.title) || asName(day.note), note: day.note }]
    : []),
  ...ideasOf(allStops(day)),
];

/** @type {Rule} */
const setDayVariants = {
  obstacle: dayGone,
  change(trip, { dayId, plan, planB }) {
    const day = dayOf(trip, dayId);
    // Another device may have moved one of the stops to another day since.
    const others = { ...trip, days: withoutId(trip.days, dayId) };
    const own = (/** @type {Variant} */ variant) => ({
      ...variant,
      stops: newStops(others, variant.stops),
    });
    const changedDay = {
      ...without(day, [...VARIANT_FIELDS, 'planB']),
      ...own(plan),
      ...(planB && { planB: own(planB) }),
    };
    const left = allStops(day).filter(({ id }) => !hasId(allStops(changedDay), id));
    return {
      ...withDay(trip, dayId, () => changedDay),
      ideas: [...trip.ideas, ...ideasOf(left)],
    };
  },
};

/** @type {Rule} */
const insertDays = {
  obstacle: (trip, { afterDayId, days, stays }) =>
    goneIf(afterDayId !== '' && !hasId(trip.days, afterDayId)) ||
    stayGone(
      withStays(trip, stays),
      days.map((/** @type {Day} */ { end }) => end),
    ),
  change: settling((trip, { afterDayId, days, stays }) => {
    const added = days
      .filter((/** @type {Day} */ { id }) => !holdsId(trip, id))
      .map((/** @type {Day} */ day) => ({
        ...day,
        stops: newStops(trip, day.stops),
        ...(day.planB && { planB: { ...day.planB, stops: newStops(trip, day.planB.stops) } }),
      }));
    const index = trip.days.findIndex(({ id }) => id === afterDayId) + 1;
    return { ...withStays(trip, stays), days: trip.days.toSpliced(index, 0, ...added) };
  }),
};

/** @type {Rule} */
const removeDays = {
  change: settling((trip, { dayIds }) => {
    const isRemoved = (/** @type {Day} */ { id }) => dayIds.includes(id);
    return {
      ...trip,
      days: trip.days.filter((day) => !isRemoved(day)),
      ideas: [...trip.ideas, ...trip.days.filter(isRemoved).flatMap(ideasOfDay)],
    };
  }),
};

/** Each listed day with those behind it that are not; those before the first under ''. @param {Trip} trip @param {string[]} dayIds */
function blocksBehind({ days }, dayIds) {
  /** @type {{ id: string, days: Day[] }[]} */
  const blocks = [{ id: '', days: [] }];
  for (const day of days) {
    if (dayIds.includes(day.id)) blocks.push({ id: day.id, days: [] });
    blocks[blocks.length - 1].days.push(day);
  }
  return blocks;
}

/** @type {Rule} */
const orderDays = {
  change: settling((trip, { dayIds, ends }) => {
    const blocks = inOrder(blocksBehind(trip, dayIds), ['', ...dayIds]);
    const endOf = new Map(
      ends.map((/** @type {{ dayId: string, end: any }} */ { dayId, end }) => [dayId, end]),
    );
    const withEnd = (/** @type {Day} */ day) => {
      const end = endOf.get(day.id);
      return !end || stayGone(trip, [end]) ? day : { ...day, end };
    };
    return { ...trip, days: blocks.flatMap(({ days }) => days).map(withEnd) };
  }),
};

/** @type {Rule} */
const splitDay = {
  obstacle: (trip, { dayId, end, stay }) =>
    dayGone(trip, { dayId }) ||
    stayGone(withStays(trip, listed(stay)), [end]) ||
    (dayOf(trip, dayId).lineId ? 'exactLine' : ''),
  change: settling((trip, { dayId, movedStopIds, nightStopId, end, stay, newDay }) => {
    if (holdsId(trip, newDay.id)) return trip;
    const day = dayOf(trip, dayId);
    const isMoved = (/** @type {Stop} */ { id }) => movedStopIds.includes(id);
    const second = {
      ...newDay,
      ...only(day, SHARED_FIELDS),
      stops: day.stops.filter(isMoved),
      end: day.end,
    };
    const first = {
      ...day,
      stops: withoutId(
        day.stops.filter((/** @type {Stop} */ stop) => !isMoved(stop)),
        nightStopId,
      ),
      end,
    };
    const { stays } = withStays(trip, listed(stay));
    return {
      ...trip,
      stays,
      days: trip.days.flatMap((other) => (other.id === dayId ? [first, second] : [other])),
    };
  }),
};

/** The active day after this one; itself being gone, there is none. @param {Trip} trip @param {string} dayId */
export function dayAfter(trip, dayId) {
  const days = activeDays(trip);
  const index = days.findIndex(({ id }) => id === dayId);
  return index === -1 ? undefined : days[index + 1];
}

/** The closed roads of both, each once. @param {Day} day @param {Day} next @returns {Pick<Day, 'avoid'>} none for none */
function joinedAvoid(day, next) {
  const avoid = [...(day.avoid ?? []), ...(next.avoid ?? [])];
  const byPlace = new Map(avoid.map((point) => [`${point.lat},${point.lon}`, point]));
  return avoid.length > 0 ? { avoid: [...byPlace.values()] } : {};
}

/** @type {Rule} */
const joinDays = {
  obstacle(trip, { dayId, nextDayId }) {
    if (!hasId(trip.days, dayId)) return 'gone';
    if (!hasId(trip.days, nextDayId)) return '';
    if (dayAfter(trip, dayId)?.id !== nextDayId) return 'notNeighbours';
    return [dayId, nextDayId].some((id) => dayOf(trip, id).lineId) ? 'exactLine' : '';
  },
  change: settling((trip, { dayId, nextDayId }) => {
    const next = dayOf(trip, nextDayId);
    if (!next) return trip;
    const joined = withDay(trip, dayId, (day) => ({
      ...day,
      title: day.title || next.title,
      note: joinedNotes([day.note, next.note]),
      stops: [...day.stops, ...next.stops],
      ...joinedAvoid(day, next),
      ...joinedRoadFields(day, next),
      end: next.end,
    }));
    return {
      ...joined,
      days: withoutId(joined.days, nextDayId),
      ideas: [...trip.ideas, ...ideasOf(allStops({ ...next, stops: [] }))],
    };
  }),
};

/** @param {{ id: string }[]} items */
const idsOf = (items) => items.map(({ id }) => id);
/** @param {string[]} one @param {string[]} other */
const sameIds = (one, other) => [...one].sort().join() === [...other].sort().join();

/** Each part names its target, as every operation; its stays keep their status. @type {Rule} */
const turnTrip = {
  obstacle: (trip, { days, stays }) =>
    goneIf(
      !sameIds([trip.days, trip.days.flatMap(allStops), trip.stays].flatMap(idsOf), [
        ...days.flatMap((/** @type {any} */ { dayId, stopIds }) => [dayId, ...stopIds]),
        ...stays.map((/** @type {any} */ { stayId }) => stayId),
      ]),
    ),
  change: (trip, { start, days, stays }) => ({
    ...trip,
    start,
    days: days.map((/** @type {any} */ { dayId, stopIds, end, motorwayAt, planBMotorwayAt }) => {
      const { stops, planB, ...day } = dayOf(trip, dayId);
      return {
        ...day,
        stops: inOrder(stops, stopIds),
        end,
        ...(motorwayAt && { motorwayAt }),
        ...(planB && {
          planB: {
            ...planB,
            stops: inOrder(planB.stops, stopIds),
            ...(planBMotorwayAt && { motorwayAt: planBMotorwayAt }),
          },
        }),
      };
    }),
    stays: trip.stays.map((stay) => {
      const turned = stays.find(
        (/** @type {{ stayId: string }} */ { stayId }) => stayId === stay.id,
      );
      return { ...stay, ...without(turned, ['stayId']) };
    }),
  }),
};

/** @type {Record<string, Rule>} */
export const DAY_OPERATIONS = {
  /** `{ dayId, changes, unset }`: title, note and all settings */
  changeDay: {
    obstacle: dayGone,
    change: (trip, { dayId, ...change }) => withDay(trip, dayId, (day) => changed(day, change)),
  },

  /** `{ dayId, plan, planB }`: a stop that is in neither any more becomes an idea */
  setDayVariants,

  /** `{ afterDayId, days, stays }`, first with '' */
  insertDays,

  /** `{ dayIds }`: their stops and notes become ideas */
  removeDays,

  /** `{ dayIds, ends }`: a day another device added stays behind its neighbour */
  orderDays,

  /** `{ dayId, movedStopIds, nightStopId, end, stay, newDay }` */
  splitDay,

  /** `{ dayId, nextDayId }` */
  joinDays,

  /** `{ start, days: { dayId, stopIds, end, motorwayAt, planBMotorwayAt }[], stays }` */
  turnTrip,

  /** `{ dayId, stops }`: the day no longer keeps its exact line */
  makeMovable: {
    obstacle: dayGone,
    change: (trip, { dayId, stops }) =>
      withDay(trip, dayId, (day) =>
        day.lineId ? { ...without(day, ['lineId']), stops: newStops(trip, stops) } : day,
      ),
  },
};
