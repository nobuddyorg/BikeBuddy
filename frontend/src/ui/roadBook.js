// A trip on paper: only what one needs on the road, day by day.
import { formatClock, formatDay, formatDistance, formatDuration } from '../lib/format.js';
import { formatCoordinates } from '../lib/planner.js';
import { daySketch, roadBook } from '../lib/roadBook.js';
import { MAP_CREDIT } from '../lib/storyPage.js';
import { sumOfFigures } from '../lib/tripFigures.js';
import { formatTripDates } from '../lib/tripSummaries.js';
import * as i18n from './i18n.js';
import { createDrawing } from './dom.js';
import * as dom from './newTripDom.js';

const t = i18n.t;

/** Hides the app from the printer (trip-text.css). */
const PRINTS = 'prints-trip';
/** The emergency number of every country the app knows, and of many others. */
const EMERGENCY = '112';
// Its units: 10 to a millimetre.
const SKETCH = { width: 720, height: 600 };
const DOT_RADIUS = 21;
const DIGIT_DOWN = 10;
const NOTE_LINES = 26;

const appTitle = document.title;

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

function hotelBlock({ hotel, isReached }) {
  const { name, address, phone, note, status } = hotel;
  const booking = isReached
    ? [status === 'booked' ? t('stay.booked') : t('stay.idea'), checkInText(hotel)]
    : [];
  return createElement(
    'div',
    'road-book-hotel',
    paragraph('road-book-hotel-name', name || address),
    name && paragraph('', address),
    paragraph('road-book-phone', phone),
    paragraph('', booking.filter(Boolean).join(' · ')),
    isReached && paragraph('road-book-note', note),
  );
}

const wayRow = ({ name, lat, lon, minute, km }) =>
  createElement(
    'li',
    '',
    createElement('span', 'road-book-time', minute === undefined ? '' : formatClock(minute)),
    createElement(
      'span',
      'road-book-km',
      // Not "0.0 km" where the day begins.
      km ? formatDistance(km, i18n.intlLocale()) : '',
    ),
    createElement('span', '', name || formatCoordinates({ lat, lon }, i18n.intlLocale())),
  );

/** @param {{ x: number, y: number }} place @param {{ number: number, colour: string }} dot */
function createDot({ x, y }, { number, colour }) {
  const ring = { fill: '#fff', stroke: colour, 'stroke-width': 5 };
  const digits = createDrawing('text', { x, y: y + DIGIT_DOWN });
  digits.textContent = String(number);
  return [createDrawing('circle', { cx: x, cy: y, r: DOT_RADIUS, ...ring }), digits];
}

/** The way as a line, each place with its number in the list beside it. */
function createSketch(page) {
  const { width, height } = SKETCH;
  const { line, dots } = daySketch(page, SKETCH);
  const sketch = createDrawing('svg', { viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' });
  const points = line.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const { colour } = page;
  sketch.append(
    createDrawing('polyline', { points, stroke: colour }),
    // The first last: a ride home begins and ends at one place.
    ...dots
      .map((place, index) => createDot(place, { number: index + 1, colour }))
      .toReversed()
      .flat(),
  );
  return createElement(
    'figure',
    'road-book-sketch',
    sketch,
    createElement('figcaption', '', MAP_CREDIT),
  );
}

const headOf = ({ number, date }) =>
  [t('trip.day', { number }), date && formatDay(date, i18n.intlLocale())]
    .filter(Boolean)
    .join(' · ');

/** As the trip on the screen calls it. */
function nameOf({ kind, title, name }) {
  if (kind === 'rest' && !title) return t('trip.restDay', { count: 1 });
  return kind === 'loop' && !title ? t('trip.loopDay') : name;
}

/** One line each, so that what is left of the page has as many as fit. */
const notesBlock = () =>
  createElement(
    'div',
    'road-book-room',
    createElement('h3', '', t('roadBook.notes')),
    createElement(
      'div',
      'road-book-lines',
      ...Array.from({ length: NOTE_LINES }, () => createElement('div', '')),
    ),
  );

const emergencyBlock = () =>
  createElement(
    'p',
    'road-book-emergency',
    createElement('strong', '', t('roadBook.emergency', { number: EMERGENCY })),
    ` · ${t('emergency.callHint')}`,
  );

function createPage(className, ...parts) {
  const page = createElement('section', `road-book-page ${className}`, ...parts);
  page.dataset.testid = 'road-book-page';
  return page;
}

function pageOf(page) {
  const { figures, way, hotel, note, outline } = page;
  return createPage(
    'road-book-day',
    createElement(
      'h2',
      'road-book-head',
      createElement('span', 'road-book-number', headOf(page)),
      createElement('span', 'road-book-name', nameOf(page)),
    ),
    figures && paragraph('road-book-figures', figuresText(figures)),
    way.length > 0 &&
      createElement(
        'div',
        'road-book-ride',
        createElement('ol', 'road-book-way', ...way.map(wayRow)),
        outline.length > 0 && createSketch(page),
      ),
    paragraph('road-book-note', note),
    hotel && hotelBlock(page),
    notesBlock(),
    emergencyBlock(),
  );
}

const overviewRow = (page) =>
  createElement(
    'tr',
    '',
    createElement('th', '', headOf(page)),
    createElement('td', '', nameOf(page)),
    createElement('td', '', page.figures ? figuresText(page.figures) : ''),
  );

/** What the whole trip is, on a page of its own. */
function overviewOf(trip, pages) {
  const { name, description, startDate } = trip;
  const locale = i18n.intlLocale();
  const total = figuresText(sumOfFigures(pages.flatMap(({ figures }) => figures ?? [])));
  const days = t('collection.days', { count: pages.length });
  const dates = startDate && formatTripDates({ startDate, dayCount: pages.length }, locale);
  return createPage(
    '',
    createElement('h1', '', name),
    paragraph('road-book-figures', [dates, days, total].filter(Boolean).join(' · ')),
    paragraph('road-book-note', description),
    createElement('table', 'road-book-days', createElement('tbody', '', ...pages.map(overviewRow))),
    emergencyBlock(),
  );
}

/** Opens the browser's own print dialog, which can also make a PDF. */
export function printRoadBook(trip, routes) {
  const pages = roadBook(trip, routes);
  dom.tripRoadBook.replaceChildren(overviewOf(trip, pages), ...pages.map(pageOf));
  document.body.classList.add(PRINTS);
  // What the browser calls the PDF.
  document.title = trip.name;
  window.print();
}

export function clearRoadBook() {
  document.body.classList.remove(PRINTS);
  dom.tripRoadBook.replaceChildren();
  document.title = appTitle;
}
