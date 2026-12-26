// A trip on paper: only what one needs on the road, day by day.
import { formatDistance, formatDuration } from '../lib/format.js';
import { roadBook } from '../lib/roadBook.js';
import { formatClock, formatDay } from '../lib/tripWords.js';
import * as i18n from './i18n.js';
import * as dom from './newTripDom.js';

const t = i18n.t;

/** Hides the app from the printer (trip-dialogs.css). */
const PRINTS = 'prints-trip';

function createElement(tag, className, ...content) {
  const element = document.createElement(tag);
  element.className = className;
  element.append(...content.filter(Boolean));
  return element;
}

const paragraph = (className, text) => text && createElement('p', className, text);

function figuresText({ distanceKm, durationSeconds, isEstimate }) {
  const locale = i18n.intlLocale();
  const value = [
    formatDistance(isEstimate ? Math.round(distanceKm) : distanceKm, locale),
    formatDuration(durationSeconds, locale),
  ].join(' · ');
  return isEstimate ? t('trip.about', { value }) : value;
}

function checkInText({ checkInFromMinute, checkInUntilMinute }) {
  const times = [
    ['stay.checkInFrom', checkInFromMinute],
    ['stay.checkInUntil', checkInUntilMinute],
  ];
  return times
    .filter(([, minute]) => minute !== undefined)
    .map(([key, minute]) => `${t(key)} ${formatClock(minute)}`)
    .join(' · ');
}

function hotelBlock(hotel) {
  const { name, address, phone, note, status } = hotel;
  const facts = [
    status === 'booked' ? t('stay.booked') : t('stay.idea'),
    phone,
    checkInText(hotel),
  ].filter(Boolean);
  return createElement(
    'div',
    'road-book-hotel',
    paragraph('road-book-hotel-name', name || address),
    name && paragraph('', address),
    paragraph('', facts.join(' · ')),
    paragraph('road-book-note', note),
  );
}

const wayRow = ({ name, minute }) =>
  createElement(
    'li',
    '',
    createElement('span', 'road-book-time', minute === undefined ? '' : formatClock(minute)),
    createElement('span', '', name),
  );

function pageOf({ number, date, name, figures, way, hotel, note }) {
  const label = [t('trip.day', { number }), date && formatDay(date, i18n.intlLocale())];
  const named = way.filter((point) => point.name);
  return createElement(
    'section',
    'road-book-day',
    createElement(
      'h2',
      'road-book-head',
      createElement('span', 'road-book-number', label.filter(Boolean).join(' · ')),
      createElement('span', 'road-book-name', name),
    ),
    figures && paragraph('road-book-figures', figuresText(figures)),
    named.length > 0 && createElement('ul', 'road-book-way', ...named.map(wayRow)),
    paragraph('road-book-note', note),
    hotel && hotelBlock(hotel),
  );
}

/** Opens the browser's own print dialog, which can also make a PDF. */
export function printRoadBook(trip, routes) {
  dom.tripRoadBook.replaceChildren(
    createElement('h1', '', trip.name),
    ...[paragraph('road-book-note', trip.description)].filter(Boolean),
    ...roadBook(trip, routes).map(pageOf),
  );
  document.body.classList.add(PRINTS);
  window.print();
}

export function clearRoadBook() {
  document.body.classList.remove(PRINTS);
  dom.tripRoadBook.replaceChildren();
}
