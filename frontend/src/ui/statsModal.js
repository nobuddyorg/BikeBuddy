import * as i18n from './i18n.js';
import { formatDistance } from '../lib/format.js';
import { computeTourStats } from '../lib/stats.js';
import { openCollection } from './collectionList.js';
import { state } from './state.js';
import { openModal, closeModal, wireModalClose } from './modal.js';
import { selectTour } from './tourPanel.js';
import {
  createIcon,
  createTextSpan,
  setVisible,
  closeStatsButton,
  statsModal,
  statsFigures,
  statsLongest,
  statsLongestButton,
  statsLongestDetail,
  statsYearsTitle,
  statsYears,
} from './dom.js';

const t = i18n.t;

const inWords = (distance) => formatDistance(distance, i18n.intlLocale());

/** "14 rides · 2,720 km" */
const figuresOf = ({ distance, count }) =>
  t('stats.perYearRow', { distance: inWords(distance), count });

function createYearRow({ year, ...figures }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'row-btn stats-row';
  button.dataset.testid = 'stats-year';
  button.dataset.year = String(year);
  button.append(
    createTextSpan('stats-row-name', String(year)),
    ' ',
    createTextSpan('stats-row-figures', figuresOf(figures)),
    createIcon('chevron-right'),
  );
  const row = document.createElement('li');
  row.append(button);
  return row;
}

function renderStats() {
  const { distance, count, average, longestTour, perYear } = computeTourStats(state.tours);
  const hasRides = count > 0;
  statsFigures.textContent = hasRides
    ? `${figuresOf({ distance, count })} · ${t('stats.average', { distance: inWords(average) })}`
    : t('stats.noRides');
  setVisible(statsLongest, hasRides);
  statsLongestButton.dataset.tourId = longestTour?.id;
  statsLongestDetail.textContent = t('stats.longestDetail', {
    name: longestTour?.name ?? '',
    distance: inWords(longestTour?.distance),
  });
  setVisible(statsYearsTitle, perYear.length > 0);
  statsYears.replaceChildren(...perYear.map(createYearRow));
}

export function openStatsModal() {
  if (!state.user) return;
  renderStats();
  openModal(statsModal);
}

const closeStatsModal = () => closeModal(statsModal);

export function setup() {
  wireModalClose({ modal: statsModal, closeButton: closeStatsButton, onClose: closeStatsModal });
  statsLongestButton.addEventListener('click', () => {
    closeStatsModal();
    selectTour(statsLongestButton.dataset.tourId);
  });
  statsYears.addEventListener('click', ({ target }) => {
    const { year } = target.closest('button')?.dataset ?? {};
    if (!year) return;
    closeStatsModal();
    openCollection(year);
  });
}
