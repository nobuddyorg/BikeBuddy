// @ts-check

import { formatDistance, formatPercent } from './format.js';
import { formatTripDates } from './tripSummaries.js';

/** "11,920% more" says nothing any more. */
const MOST_TIMES = 3;

/**
 * What the app says about years, and about rides that may have been a trip.
 *
 * @param {{ t: (key: string, params?: object) => string, locale: string }} language
 */
export function yearWords({ t, locale }) {
  const distance = (/** @type {number} */ km) => formatDistance(km, locale);

  return {
    /** "12% more than in 2025"; '' where there is nothing to compare with. @param {{ km: number, before: { year: number, km: number } }} years */
    compared({ km, before }) {
      if (before.km === 0) return '';
      const percent = formatPercent(Math.abs(km / before.km - 1), locale);
      // As a text, or 2025 would be written like a count: "2,025".
      const year = String(before.year);
      if (percent === formatPercent(0, locale)) return t('year.same', { year });
      if (km > MOST_TIMES * before.km)
        return t('year.distance', { year, distance: distance(before.km) });
      return t(Math.max(km, before.km) === km ? 'year.more' : 'year.less', { percent, year });
    },

    /** "2025 up to the same day: 3,100 km". @param {{ year: number, km: number }} before */
    byToday: ({ year, km }) => t('year.byToday', { year: String(year), distance: distance(km) }),

    /** "A year ago today: Stelvio". @param {{ years: number, names: string[] }} found */
    ago: ({ years, names }) => t('yearAgo.text', { count: years, name: names.join(', ') }),

    /** "4 – 7 Jun 2026: 4 tours, 780 km. Was that a trip?". @param {{ startDate: string, dayCount: number, tourIds: string[], km: number }} trip */
    suggestion: ({ startDate, dayCount, tourIds, km }) =>
      t('suggestion.text', {
        dates: formatTripDates({ startDate, dayCount }, locale),
        rides: t('collection.tourCount', { count: tourIds.length }),
        distance: distance(km),
      }),
  };
}
