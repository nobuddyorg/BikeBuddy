import { expect } from 'vitest';
import { routedDays } from '../src/lib/tripDays.js';
import { applyOperations } from '../src/lib/tripOperations.js';
import { DAY_IDS, STAY_IDS, STOP_IDS } from './trips.js';

const LETTERS = new Map(
  [DAY_IDS, STOP_IDS, STAY_IDS].flatMap((ids) =>
    Object.entries(ids).map(([letter, id]) => [id, letter]),
  ),
);
const letter = (id) => LETTERS.get(id) ?? id;
const letters = (items) => items.map(({ id }) => letter(id)).join(' ');

/** Ids for whatever a test adds, readable where they show up. */
export function idMaker(group = 9) {
  let count = 0;
  return () => {
    count += 1;
    return `0000000${group}-0000-4000-8000-${String(count).padStart(12, '0')}`;
  };
}

/** The days of a trip as the plan writes them: `d2: b c > C`. */
export const outline = (trip) =>
  trip.days.map(
    ({ id, stops, end }) => `${letter(id)}: ${letters(stops)} > ${letter(end.stayId ?? end.kind)}`,
  );
/** The status of each stay, and what it is an alternative to. */
export const stayStates = (trip) =>
  trip.stays.map(({ id, status, alternativeTo }) =>
    [letter(id), status, ...(alternativeTo ? [`for ${letter(alternativeTo)}`] : [])].join(' '),
  );
export const ideaNames = (trip) => trip.ideas.map(({ name }) => name);

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const DATE = /^2\d{3}-\d{2}-\d{2}$/;
const FIELDS = {
  trip: 'kind name description startDate start defaults days stays ideas calendarSequence list costs papers cover archived',
  day: 'id title note stops end departMinute breakMinutes motorwayKm motorwayAt curvy avoidTolls avoidFerries transfer optional skipped avoid planB lineId tourIds done skippedStops',
  variant: 'stops motorwayKm motorwayAt curvy avoid avoidTolls avoidFerries',
  stop: 'id name lat lon countryCode regionCodes visitMinutes through filledUp',
  stay: 'id name address lat lon countryCode regionCodes note status bookedFrom bookedNights phone website checkInFromMinute checkInUntilMinute checkOutUntilMinute price alternativeTo wakeUpAt',
  idea: 'id name note lat lon',
  item: 'id text group done',
  costs: 'people litresPer100Km pricePerLitre lines',
  cost: 'id name stayId isFuel planned paid',
  paper: 'id name url',
};
const ROAD_FIELDS = [
  ...['transfer', 'curvy', 'motorwayKm', 'motorwayAt'],
  ...['avoid', 'avoidTolls', 'avoidFerries'],
];
const END_FIELDS = {
  stay: 'kind stayId',
  start: 'kind',
  place: 'kind name lat lon countryCode regionCodes',
  open: 'kind',
};

const variantsOf = (day) => [day, ...(day.planB ? [day.planB] : [])];
const stopsOf = (day) => variantsOf(day).flatMap(({ stops }) => stops);
const toursOf = (trip) => trip.days.flatMap(({ tourIds = [] }) => tourIds);
const marksOf = ({ done = [], skippedStops = [] }) => [...done, ...skippedStops];
const unknownFields = (what, items, fields) =>
  items.flatMap((item) =>
    Object.entries(item)
      .filter(([field, value]) => !fields.split(' ').includes(field) || value === undefined)
      .map(([field]) => `${what} with ${field}`),
  );
const flags = (item) =>
  ['transfer', 'optional', 'skipped', 'through', 'filledUp', 'done', 'isFuel'].filter(
    (flag) => flag in item && !item[flag],
  );

/** What the API refuses a trip for, as section 2 of the contracts has it; none is the good answer. */
export function broken(trip) {
  const stops = trip.days.flatMap(stopsOf);
  const { list = [], costs = { lines: [] }, papers = [] } = trip;
  const helpers = [...list, ...costs.lines, ...papers];
  const ids = [...trip.days, ...stops, ...trip.stays, ...trip.ideas, ...helpers].map(
    ({ id }) => id,
  );
  const stayIds = trip.stays.map(({ id }) => id);
  const nights = trip.days.flatMap(({ end }) => (end.kind === 'stay' ? [end.stayId] : []));
  const has = (item, field) => item[field] !== undefined;
  const rules = {
    'the kind': trip.kind === 'trip',
    'a name': trip.name.trim() !== '' && trip.ideas.every(({ name }) => name.trim() !== ''),
    'the start date': !has(trip, 'startDate') || DATE.test(trip.startDate),
    'an id that is none': ids.every((id) => UUID.test(id)),
    'an id used twice': new Set(ids).size === ids.length,
    'a night at no stay': nights.every((id) => stayIds.includes(id)),
    'an alternative to no stay': trip.stays.every(
      ({ id, alternativeTo }) =>
        alternativeTo === undefined || (alternativeTo !== id && stayIds.includes(alternativeTo)),
    ),
    'an alternative to an alternative': trip.stays.every(
      ({ alternativeTo }) => !trip.stays.some((s) => s.id === alternativeTo && s.alternativeTo),
    ),
    'half a booking': trip.stays.every(
      (stay) => has(stay, 'bookedFrom') === has(stay, 'bookedNights'),
    ),
    'half a position': trip.ideas.every((idea) => has(idea, 'lat') === has(idea, 'lon')),
    'a line and stops': trip.days.every(
      (day) =>
        !day.lineId || (day.stops.length === 0 && !ROAD_FIELDS.some((field) => field in day)),
    ),
    'days with a route': routedDays(trip).length <= 31,
    'the lists': trip.days.length >= 1 && trip.days.length <= 42,
    'stays and ideas': trip.stays.length <= 60 && trip.ideas.length <= 60,
    'the list, costs and papers':
      list.length <= 100 && costs.lines.length <= 100 && papers.length <= 30,
    'a line that says nothing': [
      ...list.map(({ text }) => text),
      ...papers.map(({ name }) => name),
    ].every((text) => text.trim() !== ''),
    'the stops of a day': trip.days.flatMap(variantsOf).every((v) => v.stops.length <= 8),
    'closed points': trip.days
      .flatMap(variantsOf)
      .every(({ avoid }) => !avoid || (avoid.length >= 1 && avoid.length <= 5)),
    'rides of a day': trip.days.every(({ tourIds = [] }) => tourIds.length <= 5),
    'a ride on two days': new Set(toursOf(trip)).size === toursOf(trip).length,
    'a mark at no stop of the day': trip.days.every((day) =>
      marksOf(day).every((id) => stopsOf(day).some((stop) => stop.id === id)),
    ),
    'a stop marked twice': trip.days.every(
      (day) => new Set(marksOf(day)).size === marksOf(day).length,
    ),
    'a long text': [...trip.days, ...trip.stays, ...trip.ideas].every(
      ({ note, name = '', title = '' }) =>
        note.length <= 2000 && name.length <= 200 && title.length <= 200,
    ),
  };
  return [
    ...Object.entries(rules).flatMap(([rule, isKept]) => (isKept ? [] : [rule])),
    ...unknownFields('trip', [trip], FIELDS.trip),
    ...unknownFields('day', trip.days, FIELDS.day),
    ...unknownFields(
      'plan B',
      trip.days.flatMap(({ planB }) => planB ?? []),
      FIELDS.variant,
    ),
    ...unknownFields('stop', stops, FIELDS.stop),
    ...unknownFields('stay', trip.stays, FIELDS.stay),
    ...unknownFields('idea', trip.ideas, FIELDS.idea),
    ...unknownFields('line of the list', list, FIELDS.item),
    ...unknownFields('costs', [costs], FIELDS.costs),
    ...unknownFields('cost', costs.lines, FIELDS.cost),
    ...unknownFields('paper', papers, FIELDS.paper),
    ...trip.days.flatMap(({ end }) => unknownFields('end', [end], END_FIELDS[end.kind])),
    ...[...trip.days, ...stops, ...list, ...costs.lines].flatMap(flags),
  ];
}

/** The operation applied where it has to be possible, and once more, which changes nothing. */
export function applied(trip, operation) {
  expect(operation).not.toHaveProperty('refused');
  const { document, skipped } = applyOperations(trip, [operation]);
  expect(skipped).toEqual([]);
  // As it waits in the browser while the page is away.
  const kept = JSON.parse(JSON.stringify(operation));
  expect(applyOperations(document, [kept])).toEqual({ document, skipped: [] });
  expect(broken(document)).toEqual([]);
  return document;
}
/** The same where it must not be possible. */
export function expectSkipped(trip, operation) {
  expect(applyOperations(trip, [operation])).toEqual({ document: trip, skipped: [operation] });
}
