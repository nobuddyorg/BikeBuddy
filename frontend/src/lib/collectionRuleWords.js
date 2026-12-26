// @ts-check

import { MAX_COLLECTION_ITEMS } from './collectionItems.js';
import { formatDistance } from './format.js';

/** @typedef {import('./collectionRule.js').Rule} Rule */

/** "Jan" to "Dec", the first one at 0. @param {string} locale @param {'short' | 'long'} [length] */
export function monthNames(locale, length = 'short') {
  const format = new Intl.DateTimeFormat(locale, { month: length, timeZone: 'UTC' });
  return Array.from({ length: 12 }, (_, month) => format.format(Date.UTC(2000, month)));
}

/**
 * What the app says about the rule that fills a collection.
 *
 * @param {{ t: (key: string, params?: object) => string, locale: string }} language
 */
export function collectionRuleWords({ t, locale }) {
  const distance = (/** @type {number} */ km) => formatDistance(km, locale);

  return {
    /** "Rides by a rule: 2026 · Jun, Jul · from 100 km". @param {Rule} rule one with a condition */
    rule({ year, months, region, minKm, maxKm, name }) {
      const names = monthNames(locale);
      const conditions = [
        year === undefined ? '' : String(year),
        months === undefined
          ? ''
          : months
              .toSorted((one, other) => one - other)
              .map((month) => names[month - 1])
              .join(', '),
        region ? t('rule.saidRegion') : '',
        minKm === undefined ? '' : t('rule.saidFrom', { distance: distance(minKm) }),
        maxKm === undefined ? '' : t('rule.saidTo', { distance: distance(maxKm) }),
        name === undefined ? '' : t('rule.saidName', { name }),
      ];
      return t('rule.said', { rule: conditions.filter(Boolean).join(' · ') });
    },

    /** "3 rides fit.", and whether there is room for all. @param {{ fitting: number, room: number }} rides */
    fitting: ({ fitting, room }) =>
      [
        t('rule.fits', { count: fitting }),
        ...(fitting > room ? [t('rule.tooMany', { count: MAX_COLLECTION_ITEMS })] : []),
      ].join(' '),

    /** "2 rides taken out by hand", '' for none. @param {Rule} [rule] */
    leftOut: ({ leftOut = [] } = {}) =>
      leftOut.length > 0 ? t('rule.leftOut', { count: leftOut.length }) : '',
  };
}
