// @ts-check

import { formatDistance } from './format.js';
import { formatTripDates } from './tripSummaries.js';

/** @typedef {import('./ridden.js').Card} Card */

/**
 * What the app says about how far a collection or a trip is.
 *
 * @param {{ t: (key: string, params?: object) => string, locale: string }} language
 */
export function collectionWords({ t, locale }) {
  const partly = (/** @type {string | number} */ ridden, /** @type {string | number} */ total) =>
    t('collection.partlyRidden', { ridden, total });

  return {
    /** "5 tours · 800 km", "8 days · 1,640 km"; without a length while one is unknown. @param {Card} card */
    size({ kind, count, km = 0 }) {
      const counted = t(kind === 'trip' ? 'collection.days' : 'collection.tourCount', { count });
      return km > 0 ? `${counted} · ${formatDistance(km, locale)}` : counted;
    },

    /** "4 – 12 Sep 2026", or '' without a date. @param {Card} card */
    dates: ({ startDate, dayCount = 1 }) =>
      startDate ? formatTripDates({ startDate, dayCount }, locale) : '',

    /** "Today: day 2 of 5" on a card, "Planned", "2 of 5 ridden", "Ridden", or "Over" once none of its days is left to ride; '' for an empty one. @param {Pick<Card, 'progress' | 'time'> & Partial<Card>} card */
    state({ progress: { state, ridden, total }, time, dayNumber: number, count }) {
      if (state === 'empty') return '';
      if (number) return t('today.title', { number, count });
      if (state === 'partly') return partly(ridden, total);
      if (state === 'ridden') return t('collection.ridden');
      return t(time === 'over' ? 'collection.over' : 'collection.planned');
    },

    /** "335 of 800 km ridden", as figures count only what was ridden. @param {{ riddenKm: number, km: number }} length */
    ridden: ({ riddenKm, km }) =>
      partly(Math.round(riddenKm).toLocaleString(locale), formatDistance(km, locale)),
  };
}
