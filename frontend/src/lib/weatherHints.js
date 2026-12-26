// @ts-check

import { DANGEROUS, dangersIn, weatherWarnings } from './dayWeather.js';
import { dryOrder } from './dryOrder.js';
import { dryStart } from './dryStart.js';
import { reachOf } from './forecastReach.js';
import { addDays, daysBetween } from './localDates.js';
import { isToCome, rainAdvice, wayOf } from './rainAdvice.js';
import { rainOnRoute } from './rainOnRoute.js';
import { setDaySettings } from './tripBlocks.js';
import { setStartDate } from './tripChanges.js';
import { nightRuns } from './tripDays.js';
import { proposed } from './tripOperations.js';
import { rainFromHours } from './weatherHours.js';

/** @typedef {import('./rainAdvice.js').KnownTrip} KnownTrip */
/** @typedef {import('./tripHints.js').Hint} Hint */
/** @typedef {import('./dryStart.js').Look} Look */

/** How the ride of a day would look on a date, nothing without a route. @param {string} dayId @param {KnownTrip} known @returns {(date: string) => Look | undefined} */
function lookOf(dayId, known) {
  const way = wayOf(dayId, known);
  const { forecast } = known;
  return (date) => {
    if (!way) return undefined;
    const { spells, unknownMinutes } = rainOnRoute({
      ...way,
      rainAt: rainFromHours({ forecast, date }),
    });
    const warnings = weatherWarnings({ ...way, forecast, date });
    return {
      isDry: spells.length === 0 && unknownMinutes === 0,
      isDangerous: dangersIn(warnings) > 0,
      isKnown: spells.length > 0 || unknownMinutes === 0,
    };
  };
}

/** @param {string} dayId @param {KnownTrip} known @returns {Hint[]} */
function dangers(dayId, known) {
  const way = wayOf(dayId, known);
  if (!way) return [];
  const date = String(known.dates.get(dayId));
  return weatherWarnings({ ...way, forecast: known.forecast, date })
    .filter(({ kind }) => DANGEROUS.includes(kind))
    .map(({ kind, ...values }) => ({ kind, dayId, dialog: 'showDay', values }));
}

/** @param {string} dayId @param {KnownTrip} known @returns {Hint[]} */
function otherDeparture(dayId, known) {
  const { rain, better } = /** @type {any} */ (rainAdvice(dayId, known));
  if (!better) return [];
  const settings = { departMinute: better.departMinute };
  const operation = setDaySettings(known.trip, { dayId, settings });
  return [{ kind: 'rain', dayId, operation, values: { spells: rain.spells } }];
}

/** Only as long as no hotel is booked, and no route is still to come. @param {KnownTrip} known @returns {Hint[]} */
function otherStart(known) {
  const { trip, readings, today } = known;
  const [firstDayId] = readings.keys();
  const isOpen = trip.stays.every(({ status }) => status !== 'booked');
  const isComplete = [...readings].every(
    ([dayId, { kind }]) => !['ride', 'loop'].includes(kind) || wayOf(dayId, known),
  );
  if (!isOpen || !isComplete || !isToCome(firstDayId, known)) return [];
  const startDate = String(trip.startDate);
  const looks = [...readings.keys()].map((dayId) => lookOf(dayId, known));
  const best = dryStart({
    startsIn: daysBetween(today, startDate),
    dayCount: looks.length,
    lookOf: (index, day) => looks[index](addDays(today, day)),
  });
  if ('none' in best) return [];
  const date = addDays(startDate, best.shift);
  const operation = setStartDate(trip, { date });
  return [{ kind: 'dryStart', operation, values: { date, count: best.count } }];
}

/** Of the loops and days of rest of each run of nights: the day a place is reached is neither, and stays the first. @param {KnownTrip} known @returns {Hint[]} */
function otherOrders(known) {
  const { trip, readings, dates, today } = known;
  const kindOf = (/** @type {string} */ dayId) => /** @type {any} */ (readings.get(dayId)).kind;
  const isMovable = (/** @type {string} */ dayId) =>
    ['loop', 'rest'].includes(kindOf(dayId)) &&
    isToCome(dayId, known) &&
    reachOf({ date: String(dates.get(dayId)), today }) === 'near';
  return nightRuns(trip).flatMap((run) => {
    const dayIds = run.map(({ id }) => id).filter(isMovable);
    const looks = dayIds.map((dayId) => lookOf(dayId, known));
    const lookOn = (/** @type {number} */ item, /** @type {number} */ slot) =>
      looks[item](String(dates.get(dayIds[slot])));
    const isLoop = dayIds.map((dayId) => kindOf(dayId) === 'loop');
    if (isLoop.some((isRidden, item) => isRidden && !lookOn(item, item)?.isKnown)) return [];
    const best = dryOrder({
      isLoop,
      looksDry(item, slot) {
        const { isDry, isDangerous } = /** @type {Look} */ (lookOn(item, slot));
        return isDry && !isDangerous;
      },
    });
    if ('none' in best) return [];
    const inOrder = new Map(best.order.map((item, slot) => [dayIds[slot], dayIds[item]]));
    const operation = proposed(trip, {
      kind: 'orderDays',
      dayIds: trip.days.map(({ id }) => inOrder.get(id) ?? id),
      ends: [],
    });
    return [{ kind: 'dryOrder', dayId: dayIds[0], operation }];
  });
}

/**
 * What the weather adds to "Worth a look", for `tripHints` to sort: only for days that are still to
 * come and near enough to say something about their hours.
 *
 * @param {KnownTrip} known
 * @returns {Hint[]}
 */
export function weatherHints(known) {
  const { readings, dates, today } = known;
  const near = [...readings.keys()].filter(
    (dayId) =>
      isToCome(dayId, known) && reachOf({ date: String(dates.get(dayId)), today }) === 'near',
  );
  return [
    ...near.flatMap((dayId) => [...dangers(dayId, known), ...otherDeparture(dayId, known)]),
    ...otherStart(known),
    ...otherOrders(known),
  ];
}
