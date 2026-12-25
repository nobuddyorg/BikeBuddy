// What an open collection says of itself: its cover, name, dates, sums and description.
import { collectionTotals } from '../lib/collections.js';
import { figureRuns } from '../lib/collectionView.js';
import { formatDateRange, formatDistance, formatDuration, formatElevation } from '../lib/format.js';
import * as i18n from './i18n.js';
import { createTextSpan, hideElement, setVisible, showElement } from './dom.js';
import * as dom from './collectionDom.js';
import { stripes } from './collectionThumb.js';

const t = i18n.t;

const isKnown = (value) => value !== undefined;

/** A figure whose text does not say what it is has a name for a screen reader. */
function createFigure({ text, name }) {
  const figure = document.createElement('li');
  if (name) figure.append(createTextSpan('visually-hidden', `${name}: `));
  for (const run of figureRuns(text)) {
    if (!run.isNumber) {
      figure.append(run.text);
      continue;
    }
    const number = document.createElement('strong');
    number.textContent = run.text;
    figure.append(number);
  }
  return figure;
}

function figuresOf({ count, distance, elevationGain, movingSeconds, maxElevation }) {
  const locale = i18n.intlLocale();
  return [
    { text: t('collection.tourCount', { count }) },
    isKnown(distance) && { text: formatDistance(distance, locale), name: t('detail.distance') },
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

function renderCover({ cover, tourCount }) {
  dom.collectionHero.style.backgroundImage = stripes(tourCount);
  if (!cover) {
    hideElement(dom.collectionCover);
    dom.collectionCover.removeAttribute('src');
    return;
  }
  if (dom.collectionCover.getAttribute('src') === cover.url) return;
  dom.collectionCover.src = cover.url;
  showElement(dom.collectionCover);
}

/** Only the name, known from the list before the rest is loaded. */
export function renderName(name) {
  dom.collectionTitle.textContent = name;
}

export function renderHead({ collection, tours, highlights }) {
  const totals = collectionTotals(tours);
  renderName(collection.name);
  renderCover({ cover: highlights.cover, tourCount: tours.length });
  const hasTours = tours.length > 0;
  setVisible(dom.shareCollectionButton, hasTours);
  setVisible(dom.collectionDates, hasTours);
  dom.collectionDates.textContent = hasTours ? formatDateRange(totals, i18n.intlLocale()) : '';
  dom.collectionFigures.replaceChildren(...figuresOf(totals).map(createFigure));
  dom.collectionDescription.textContent = collection.description;
  setVisible(dom.collectionDescription, collection.description !== '');
}

export function clearHead() {
  renderCover({ tourCount: 1 });
  hideElement(dom.shareCollectionButton);
  dom.collectionDates.textContent = '';
  dom.collectionFigures.replaceChildren();
  dom.collectionDescription.textContent = '';
}

// The colours of its lines stay in its place.
dom.collectionCover.addEventListener('error', () => hideElement(dom.collectionCover));
