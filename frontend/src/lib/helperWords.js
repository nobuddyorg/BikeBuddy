// @ts-check

import { formatDistance, formatDuration, formatMoney, formatPercent } from './format.js';

/** @typedef {import('./tripDays.js').Money} Money */

const COMPASS = [
  'north',
  'northEast',
  'east',
  'southEast',
  'south',
  'southWest',
  'west',
  'northWest',
];
const DEGREES_PER_POINT = 360 / COMPASS.length;
/** So near that nobody would call it beside the route. */
const ON_ROUTE_KM = 0.05;
// Below it, a share is not worth a word.
const WORTH_SAYING = 0.25;
/** @param {number} share */
const toTenths = (share) => Math.round(share * 10) / 10;

/**
 * The sentences of what helps to plan a trip: first draft, places on the way, fuel, costs, loops and
 * holidays.
 *
 * @param {{ translate: (key: string, values?: Record<string, string | number>) => string, locale: string }} language
 */
export function createHelperWords({ translate, locale }) {
  const distance = (/** @type {number} */ km) => formatDistance(km, locale);
  const money = (/** @type {Money} */ amount) => formatMoney(amount, locale);

  return {
    money,

    /** "4 days, 771 km, 18 hr 0 min of riding". @param {{ days: number, distanceKm: number, seconds: number }} draft */
    draftSummary: ({ days, distanceKm, seconds }) =>
      translate('draft.summary', {
        count: days,
        distance: distance(distanceKm),
        duration: formatDuration(seconds, locale),
      }),

    /** Where a day of a first draft ends: near a town, or at the destination. @param {{ number: number, place: string, isLast: boolean }} day */
    draftDay: ({ number, place, isLast }) =>
      translate(isLast ? 'draft.dayTo' : 'draft.dayNear', { number, place }),

    /** @param {number} km as the crow flies between two places of a first draft */
    draftTooFar: (km) => translate('draft.tooFar', { distance: distance(km) }),

    /** One without a name is called what it is. @param {{ kind: string, name: string }} place */
    nearbyName: ({ kind, name }) => name || translate(`nearby.${kind}`),

    /**
     * How far a place on the way is from where the rider asked, and from the route where that is known.
     *
     * @param {{ distanceKm: number, fromRouteKm?: number }} place
     */
    nearbyAway({ distanceKm, fromRouteKm }) {
      const away = translate('nearby.away', { distance: distance(distanceKm) });
      if (fromRouteKm === undefined) return away;
      const beside =
        fromRouteKm < ON_ROUTE_KM
          ? translate('nearby.onRoute')
          : translate('nearby.fromRoute', { distance: distance(fromRouteKm) });
      return `${away} · ${beside}`;
    },

    /** @param {number} km how far into the day the range of the tank ends */
    fuelEnds: (km) => translate('fuel.ends', { distance: distance(km) }),

    /** @param {{ share: Money, rest: Money }} split `rest` is what does not divide */
    perPerson: ({ share, rest }) =>
      rest.amount > 0
        ? translate('costs.perPersonRest', { amount: money(share), rest: money(rest) })
        : translate('costs.perPerson', { amount: money(share) }),

    /** "To the north-east". @param {number} bearing in degrees, clockwise from north */
    loopDirection: (bearing) =>
      translate(`loop.${COMPASS[Math.round(bearing / DEGREES_PER_POINT) % COMPASS.length]}`),

    /** "64 km, 2 hr 49 min". @param {{ distanceKm: number, seconds: number }} loop */
    loopFigures: ({ distanceKm, seconds }) =>
      [distance(distanceKm), formatDuration(seconds, locale)].join(', '),

    /** What else a rider wants to know of a loop, '' for nothing. @param {{ twiceShare: number, riddenShare: number }} loop shares of its length */
    loopNotes: ({ twiceShare, riddenShare }) =>
      [
        { key: 'loop.twice', share: twiceShare },
        { key: 'loop.ridden', share: riddenShare },
      ]
        .filter(({ share }) => share >= WORTH_SAYING)
        .map(({ key, share }) =>
          translate(key, { percent: formatPercent(toTenths(share), locale) }),
        )
        .join(' · '),

    /**
     * What a holiday may mean; '' where there is none or nobody knows, which is never said.
     *
     * @param {{ kind: import('./holidays.js').Holiday['kind'], country: string, town: string }} holiday
     *   `country` its code, `town` a place of the day that lies in the region
     */
    holiday({ kind, country, town }) {
      if (kind === 'country') {
        const place = String(new Intl.DisplayNames(locale, { type: 'region' }).of(country));
        return translate('holiday.country', { place });
      }
      if (kind === 'region' || kind === 'partly')
        return translate(`holiday.${kind}`, { place: town });
      return '';
    },
  };
}
