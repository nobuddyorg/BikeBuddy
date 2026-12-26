// The rides of one year, looked back on like a collection. It is worked out from the list of rides each time
// and stored nowhere.
import { formatDistance } from '../lib/format.js';
import { lookBackOfCollection } from '../lib/lookBack.js';
import { lookBackWords } from '../lib/lookBackWords.js';
import { yearView } from '../lib/yearView.js';
import * as i18n from './i18n.js';
import { clearItems, drawItems, forgetFit, showItems } from './collectionMap.js';
import { setVisible } from './dom.js';
import { TOUR_CLOSED, TOURS_CHANGED, TOURS_LOADED, whenAnnounced } from './events.js';
import { createFigure } from './figureList.js';
import { selectLine } from './lineSelection.js';
import { leaveLookBack, showLookBack } from './lookBack.js';
import * as dom from './lookBackDom.js';
import { createPanelFrame } from './panelFrame.js';
import { openCardId } from './routes.js';
import { state } from './state.js';
import { selectTour } from './tourPanel.js';
import { focusYearCard } from './yearCards.js';
import { renderYearMonths } from './yearMonths.js';

let selectedId = '';

const frame = createPanelFrame({
  panel: dom.yearPanel,
  title: dom.yearTitle,
  onLeave() {
    selectedId = '';
    leaveLookBack(dom.yearPanel);
    forgetFit();
    clearItems();
  },
  focusRow: focusYearCard,
});

const yearShown = () => yearView({ tours: state.tours, year: Number(frame.shownId()) });

const distance = (km) => formatDistance(km, i18n.intlLocale());
const wordsNow = () => lookBackWords({ t: i18n.t, locale: i18n.intlLocale() });

/** Names the selected ride, which only the map shows, and is the way to it. */
function renderRide(lookBack) {
  const part = lookBack.parts.find(({ id }) => id === selectedId);
  if (!part) selectedId = '';
  setVisible(dom.yearRideButton, part !== undefined);
  const words = wordsNow();
  const { km } = part?.figures ?? {};
  const said = part ? [words.name(lookBack, part), words.date(part), km && distance(km)] : [];
  dom.yearRideText.textContent = said.filter(Boolean).join(' · ');
  dom.yearStatus.textContent = dom.yearRideText.textContent;
}

/** Marks a ride on the map and names it; '' lets go. */
function select(tourId) {
  selectedId = tourId;
  selectLine(tourId);
  renderRide(lookBackOfCollection(yearShown()));
}

/** Without numbers: hundreds of them would cover the lines, and no list of rides is beside the map. */
const shownOnMap = () => ({
  items: yearShown().items.map((item) => ({ ...item, number: undefined })),
  selected: selectedId,
  onSelect: select,
  onMenu: ({ id }) => selectTour(id),
});

function render() {
  const view = yearShown();
  const lookBack = lookBackOfCollection(view);
  dom.yearTitle.textContent = view.collection.name;
  setVisible(dom.yearNone, view.items.length === 0);
  setVisible(dom.yearFigures, view.items.length > 0);
  dom.yearFigures.replaceChildren(...wordsNow().totals(lookBack).map(createFigure));
  renderYearMonths(Number(frame.shownId()));
  showLookBack({ lookBack, panel: dom.yearPanel, onSelect: select });
  renderRide(lookBack);
  drawItems(shownOnMap());
}

/** The lines come later than the figures, and there is no replay without them. */
async function renderMap() {
  await showItems(shownOnMap());
  if (frame.shownId()) render();
}

/** Opens it over the page of collections, with one Back step. @param {string} year */
export async function openYearPanel(year) {
  selectedId = '';
  forgetFit();
  // Draws it, by what it announces.
  frame.show(year);
  await renderMap();
}

whenAnnounced(TOURS_LOADED, () => {
  if (!frame.shownId()) return;
  render();
  renderMap();
});

/** A ride was changed, or its card lies on the map, which it then has to itself. */
whenAnnounced(TOURS_CHANGED, () => {
  if (!frame.shownId()) return;
  if (openCardId()) clearItems();
  render();
});

/** The card of a ride lay over it and has closed. */
whenAnnounced(TOUR_CLOSED, () => {
  if (!frame.shownId() || openCardId()) return;
  forgetFit();
  clearItems();
  renderMap();
  if (dom.yearPanel.contains(document.activeElement)) return;
  (selectedId ? dom.yearRideButton : dom.yearTitle).focus({ preventScroll: true });
});

dom.closeYearButton.addEventListener('click', frame.close);
dom.yearRideButton.addEventListener('click', () => selectTour(selectedId));
