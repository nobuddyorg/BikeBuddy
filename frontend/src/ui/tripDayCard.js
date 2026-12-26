import { formatDistance } from '../lib/format.js';
import { formatDay } from '../lib/tripWords.js';
import * as i18n from './i18n.js';
import { createIcon, createTextSpan } from './dom.js';

const t = i18n.t;

/** @typedef {ReturnType<typeof import('../lib/tripDays.js').readDays>[number]} Reading */
/**
 * @typedef {{
 *   trip: import('../lib/tripDays.js').Trip,
 *   routes: Map<string, import('../lib/tripRoutes.js').DayRoute>,
 *   numbers: Map<string, number>,
 *   dates: Map<string, string>,
 *   figures: Map<string, import('../lib/tripFigures.js').Figures>,
 * }} Known what is known of all days, worked out once for the whole list
 */

/**
 * The card of a day: its head selects it, and what belongs to the selected one opens inside.
 *
 * Still to come: names, colours, rest days, the menu button and the opened day (tripDayDetails.js).
 *
 * @param {Reading} reading @param {Known} known
 */
export function createDayCard({ day }, { numbers, dates, figures }) {
  const locale = i18n.intlLocale();
  const date = dates.get(day.id);
  const figure = figures.get(day.id);
  const distance = figure && formatDistance(figure.distanceKm, locale);
  const meta = [
    date && formatDay(date, locale),
    distance && (figure.isEstimate ? t('trip.about', { value: distance }) : distance),
  ];
  const head = document.createElement('button');
  head.type = 'button';
  head.className = 'collection-row';
  head.dataset.testid = 'trip-day-head';
  head.dataset.action = 'select-day';
  head.dataset.dayId = day.id;
  head.append(
    createTextSpan('collection-row-name', t('trip.day', { number: numbers.get(day.id) })),
    ' ',
    createTextSpan('collection-row-meta', meta.filter(Boolean).join(' · ')),
  );
  const menu = document.createElement('button');
  menu.type = 'button';
  menu.className = 'btn btn-ghost collection-icon-btn';
  menu.dataset.action = 'day-menu';
  menu.dataset.dayId = day.id;
  menu.setAttribute('aria-label', t('trip.dayMenuAria', { number: numbers.get(day.id) }));
  menu.append(createIcon('more'));
  const card = document.createElement('li');
  card.className = 'trip-day';
  card.dataset.testid = 'trip-day';
  card.append(head, menu);
  return card;
}
