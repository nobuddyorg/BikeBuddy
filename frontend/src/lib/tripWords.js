// @ts-check

import { formatClock, formatDay, formatDistance, formatDuration } from './format.js';
import { dayNumbers } from './tripDays.js';
import { endPlace } from './tripNames.js';
import { createWeatherWords } from './weatherWords.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./dayLoad.js').Load} Load */
/** @typedef {import('./tripHints.js').Hint} Hint */
/** @typedef {import('./tripHints.js').Fit} Fit */
/** @typedef {ReturnType<typeof import('./bookingFit.js').checkInFit>} CheckInFit */
/** @typedef {Record<string, string | number>} Values */
/**
 * @typedef {{ kind: 'startsElsewhere' | 'lineStartsElsewhere', dayId: string, km: number }
 *   | { kind: 'stopsToIdeas', dayId: string, count: number }
 *   | { kind: 'pointsLeftOut', dayId: string, kept: number, of: number }} Notice
 */

const SECONDS_PER_MINUTE = 60;

const ARRIVAL_KEYS = {
  early: 'stay.arriveEarly',
  fits: 'stay.arriveFits',
  tight: 'stay.arriveTight',
  late: 'stay.arriveLate',
  unknown: 'stay.arriveUnknown',
};

/** @type {Record<string, string>} what else a booking can be is no news */
const BOOKING_KEYS = {
  fits: 'stay.bookingFits',
  unused: 'stay.bookingUnused',
  otherDate: 'stay.bookingOtherDate',
  tooFewNights: 'stay.bookingNights',
  tooManyNights: 'stay.bookingNights',
};

/** Whether the day gets another start, its own or the trip's. @param {any} operation */
const isOtherStart = ({ changes, unset }) =>
  'departMinute' in changes || unset.includes('departMinute');

/** @param {{ days: { id: string }[] }} trip @param {string} [dayId] @returns {any} */
const dayOf = (trip, dayId) => trip.days.find(({ id }) => id === dayId);

/** @param {Trip} trip @param {string} [dayId] */
const numberOf = (trip, dayId) => Number(dayNumbers(trip).get(String(dayId)));

/**
 * Turns what the rules of a trip answer into sentences.
 *
 * @param {{ translate: (key: string, values?: Values) => string, locale: string }} language
 */
export function createTripWords({ translate, locale }) {
  const nights = (/** @type {number} */ count) => translate('stay.nights', { count });
  const minutesLong = (/** @type {number} */ minutes) =>
    formatDuration(minutes * SECONDS_PER_MINUTE, locale);
  const day = (/** @type {string} */ date) => formatDay(date, locale);
  const weather = createWeatherWords({ translate, locale });

  /** What a booking and the trip do not agree on. @param {any} [booking] @returns {Values} */
  const bookingValues = ({ bookedFrom, arrives, booked, needed } = {}) => ({
    ...(bookedFrom && { booked: day(bookedFrom), arrives: day(arrives) }),
    ...(booked && { booked: nights(booked), needed: nights(needed) }),
  });

  /** @param {Trip} trip @param {any} operation what the button of a hint does */
  function actionOf(trip, operation) {
    const { kind, changes, date, dayIds } = operation;
    if (kind === 'setStartDate') return translate('trip.hintDo.startOn', { date: day(date) });
    if (kind === 'removeDays') {
      return translate('trip.hintDo.fewerRestDays', { count: dayIds.length });
    }
    if (kind === 'orderDays') return translate('trip.hintDo.order');
    if (kind === 'changeStay') {
      return translate(changes.status === 'toCancel' ? 'trip.hintDo.toCancel' : 'stay.isCancelled');
    }
    if (isOtherStart(operation)) {
      const { departMinute = trip.defaults.departMinute } = changes;
      return translate('trip.hintDo.leaveAt', { time: formatClock(departMinute) });
    }
    if (changes.avoid) return translate('trip.hintDo.goRound');
    return translate(changes.transfer ? 'trip.hintDo.transfer' : 'trip.hintDo.lessCurvy');
  }

  /** @param {{ dialog: string, dayId?: string }} hint @param {Trip} trip */
  function openingOf({ dialog, dayId }, trip) {
    if (dialog === 'showDay') {
      return translate('trip.hintDo.showDay', { number: numberOf(trip, dayId) });
    }
    return translate(dialog === 'findFuel' ? 'trip.hintDo.findFuel' : 'trip.chooseNight');
  }

  return {
    /** @param {string} code of any `{ refused }` */
    refusal(code) {
      const key = `trip.refused.${code}`;
      const text = translate(key);
      return text === key ? translate('errors.unexpected') : text;
    },

    /** What reading a file, a text or plans had to change. @param {Notice} notice @param {Trip} trip the trip it became */
    notice({ kind, dayId, ...values }, trip) {
      const { km, ...others } = /** @type {any} */ (values);
      return translate(`trip.notice.${kind}`, {
        number: numberOf(trip, dayId),
        distance: formatDistance(km, locale),
        ...others,
      });
    },

    /**
     * A hint and what its button does.
     *
     * @param {Hint} hint
     * @param {{ trip: Trip, loads: Map<string, Load[]>, fits: Fit[] }} known as `tripHints` took it
     * @returns {{ text: string, action: string }}
     */
    hint({ kind, dayId, stayId, operation, dialog, values = {} }, { trip, loads, fits }) {
      const end = stayId ? { kind: 'stay', stayId } : dayOf(trip, dayId)?.end;
      /** @type {any} */
      const load = loads.get(String(dayId))?.find((one) => one.kind === kind);
      const booking = fits.find((fit) => fit.stayId === stayId)?.booking;
      const text = translate(`trip.hint.${kind}`, {
        ...(end && { place: endPlace(trip, end)?.name || translate('stay.unnamed') }),
        ...(dayId && { number: numberOf(trip, dayId) }),
        ...(load && {
          duration: load.seconds ? formatDuration(load.seconds, locale) : minutesLong(load.minutes),
        }),
        ...bookingValues(booking),
        ...weather.values(values),
      });
      return {
        text,
        action: dialog ? openingOf({ dialog, dayId }, trip) : actionOf(trip, operation),
      };
    },

    /** When the rider gets to the hotel, beside its check-in. @param {CheckInFit} fit @param {number} arriveMinute */
    arrival: ({ kind, minutes }, arriveMinute) =>
      translate(ARRIVAL_KEYS[kind], {
        time: formatClock(arriveMinute),
        duration: minutesLong(minutes),
      }),

    /** Whether the booking is for the right nights; '' where there is nothing to say. @param {Fit['booking']} booking */
    booking(booking) {
      const key = BOOKING_KEYS[booking.kind];
      return key ? translate(key, bookingValues(booking)) : '';
    },
  };
}
