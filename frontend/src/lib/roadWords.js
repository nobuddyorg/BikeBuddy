// @ts-check

import { formatClock, formatDay, formatDistance } from './format.js';

/** @typedef {Record<string, string | number>} Values */
/** @typedef {{ date: string, minute: number }} Moment where the rider is: 'YYYY-MM-DD', minutes after midnight */

/**
 * Turns what is known on the road into sentences: of the copy on the device, of today and its hotel, of
 * the rides of a day, and what the rider tells somebody else.
 *
 * @param {{ translate: (key: string, values?: Values) => string, locale: string }} language
 */
export function createRoadWords({ translate, locale }) {
  /** @param {string} key which has a twin with `Day` for another date than today's @param {{ copied: Moment, today: string }} known */
  function asOf(key, { copied: { date, minute }, today }) {
    const time = formatClock(minute);
    if (date === today) return translate(key, { time });
    return translate(`${key}Day`, { date: formatDay(date, locale), time });
  }

  return {
    /** Above a trip that is shown from the copy on this device. @param {{ copied: Moment, today: string }} known */
    offline: (known) => asOf('offline.since', known),

    /** In a trip that this device holds a copy of. @param {{ copied: Moment, today: string }} known */
    ready: (known) => asOf('offline.ready', known),

    /** When the hotel lets riders in; '' where that is not known. @param {{ checkInFromMinute?: number, checkInUntilMinute?: number }} stay */
    checkIn({ checkInFromMinute, checkInUntilMinute }) {
      const from = checkInFromMinute === undefined ? '' : formatClock(checkInFromMinute);
      const until = checkInUntilMinute === undefined ? '' : formatClock(checkInUntilMinute);
      if (from && until) return translate('today.checkIn', { from, until });
      if (from) return translate('today.checkInFrom', { from });
      return until && translate('today.checkInUntil', { until });
    },

    /** Whether a ride belongs to a day, and what its button does. @param {{ kind: 'fits' | 'maybe', name: string, number: number }} match `number` is the day's */
    match: ({ kind, name, number }) => ({
      text: translate(`rides.${kind}`, { name, number }),
      action: translate('rides.add', { number }),
    }),

    /** @param {{ plannedKm: number, riddenKm: number }} day */
    plannedAndRidden: ({ plannedKm, riddenKm }) =>
      translate('rides.plannedAndRidden', {
        planned: formatDistance(plannedKm, locale),
        ridden: formatDistance(riddenKm, locale),
      }),

    /** The photos that wait on this device for a ride of the day, and what the button does once there is one. @param {{ count: number, number: number }} waiting `number` is the day's */
    waitingPhotos: (waiting) => ({
      text: translate('waiting.count', waiting),
      action: translate('waiting.add', waiting),
    }),

    /** What somebody at home reads. @param {{ place: string, arriveMinute: number }} arrival */
    arrivalMessage: ({ place, arriveMinute }) =>
      translate('tell.arrivalText', { place, time: formatClock(arriveMinute) }),
  };
}
