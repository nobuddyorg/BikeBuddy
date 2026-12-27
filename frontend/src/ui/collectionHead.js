// What an open collection says of itself: its name, dates, sums, how far it is ridden, and its description.
import { countedItems } from '../lib/collectionItems.js';
import { collectionTotals } from '../lib/collections.js';
import { collectionWords } from '../lib/collectionWords.js';
import { formatDateRange, formatDistance, formatDuration, formatElevation } from '../lib/format.js';
import { lackingIn } from '../lib/lookBack.js';
import { lookBackWords } from '../lib/lookBackWords.js';
import { lengthOf, ridden } from '../lib/ridden.js';
import * as i18n from './i18n.js';
import { hideElement, setVisible } from './dom.js';
import * as dom from './collectionDom.js';
import { createFigure } from './figureList.js';
import { renderProgress } from './progressLine.js';

const t = i18n.t;

const isKnown = (value) => value !== undefined;

/** "335 of 800 km ridden" beside planned routes, else only how far. */
function distanceOf({ progress, length }) {
  const locale = i18n.intlLocale();
  if (progress.state === 'partly') return collectionWords({ t, locale }).ridden(length);
  return length.km > 0 ? formatDistance(length.km, locale) : '';
}

/** All but the first two are of the rides alone: nobody knows more of a planned route. */
function figuresOf({ tours, progress, length }) {
  const locale = i18n.intlLocale();
  const { elevationGain, movingSeconds, maxElevation } = collectionTotals(tours);
  const distance = distanceOf({ progress, length });
  return [
    progress.total > 0 && { text: t('collection.tourCount', { count: progress.total }) },
    distance && { text: distance, name: t('detail.distance') },
    isKnown(movingSeconds) && {
      text: formatDuration(movingSeconds, locale),
      name: t('detail.movingTime'),
    },
    isKnown(elevationGain) && {
      text: t('collection.climb', { height: formatElevation(elevationGain, locale) }),
    },
    isKnown(maxElevation) && {
      text: t('collection.highest', { height: formatElevation(maxElevation, locale) }),
    },
  ].filter(Boolean);
}

/** What the sums leave out. */
function leftOutOf({ items, tours }) {
  const parts = items
    .filter(({ tour }) => tour)
    .map(({ tour, ...item }) => ({ ...item, rides: [tour] }));
  const { movingSeconds, elevationGain: climbMetres } = collectionTotals(tours);
  const totals = { movingSeconds, climbMetres, ...lackingIn(parts) };
  const words = lookBackWords({ t, locale: i18n.intlLocale() });
  return words.leftOut({ kind: 'collection', parts, totals });
}

/** Only the name, known from the list before the rest is loaded. */
export function renderName(name) {
  dom.collectionTitle.textContent = name;
  // Two lines at most are shown.
  dom.collectionTitle.title = name;
}

/** @param {ReturnType<import('./collectionSaving.js').viewOf>} view */
export function renderHead({ collection, items, tours }) {
  renderName(collection.name);
  const counted = countedItems(items);
  const [progress, length] = [ridden(counted), lengthOf(counted)];
  dom.collectionDates.textContent =
    tours.length > 0 ? formatDateRange(collectionTotals(tours), i18n.intlLocale()) : '';
  dom.collectionFigures.replaceChildren(
    ...[...figuresOf({ tours, progress, length }), ...leftOutOf({ items, tours })].map(
      createFigure,
    ),
  );
  renderProgress(dom.collectionProgress, { progress, time: '' });
  dom.collectionDescription.textContent = collection.description;
  setVisible(dom.collectionDescription, collection.description !== '');
}

export function clearHead() {
  hideElement(dom.collectionProgress);
  dom.collectionDates.textContent = '';
  dom.collectionFigures.replaceChildren();
  dom.collectionDescription.textContent = '';
}
