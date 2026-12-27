// An open trip: its panel in the place of the list. Who draws what of it: tripHead.js the name, dates
// and sums, tripDays.js the days and nights, tripHintBox.js and tripIdeas.js what is around them, tripMap.js
// the map. All of them draw only on what is announced below.
import * as i18n from './i18n.js';
import { state } from './state.js';
import {
  OFFLINE_CHANGED,
  TRIP_CHANGED,
  TRIP_SELECTED,
  WEATHER_CHANGED,
  whenAnnounced,
} from './events.js';
import { hideElement, setVisible } from './dom.js';
import * as dom from './tripDom.js';
import { closeAllModals } from './modal.js';
import { createPanelFrame } from './panelFrame.js';
import { leaveRainMap, offerRainMap } from './rainMapEntry.js';
import { createSaveStatus } from './saveStatus.js';
import { summaryOf } from './collectionSummaries.js';
import { askForClosures, leaveClosures } from './tripClosures.js';
import { addDayAtEnd } from './tripDayActions.js';
import { renderDays, setupDays, showSelection } from './tripDays.js';
import { clearHead, renderHead, renderName, setupHead } from './tripHead.js';
import { foldHints, renderHints, setupHints } from './tripHintBox.js';
import { renderIdeas, setupIdeas } from './tripIdeas.js';
import { readTrip } from './tripKnown.js';
import { clearTripMap, drawTrip, markSelectedOnMap } from './tripMap.js';
import { closeTripMenus, setupTripMenus } from './tripMenus.js';
import { removeNotice } from './tripNotice.js';
import { forgetNews, sayNewDistances, saySelectedDay } from './tripNews.js';
import { askForRoutes, stopAskingForRoutes } from './tripRoutes.js';
import { focusCard } from './collectionsPage.js';
import { forgetSelection, selectedInTrip, selectInTrip } from './tripSelection.js';
import { leaveRoad, showRoad } from './tripRoad.js';
import { leaveRiddenRoads } from './tripScreens.js';
import { dropTrip, holdTrip, saveNow, saving, trip } from './tripStore.js';
import { leaveWeather, showWeather } from './tripWeather.js';
import { toast } from './toast.js';

const t = i18n.t;

const NOT_FOUND = 404;

const saveStatus = createSaveStatus(dom.tripSaveStatus);

const isLoaded = () => shownId() !== '' && trip() !== undefined;

/** What lies beside the days: weather, and rain on the map. @param {import('./tripKnown.js').Known} known */
function showFound(known) {
  showWeather(known);
  offerRainMap(known);
}

function render() {
  const known = readTrip();
  renderHead(known);
  renderHints(known);
  renderDays();
  renderIdeas();
  sayNewDistances(known);
  drawTrip();
  askForRoutes();
  askForClosures(known);
  showFound(known);
  showRoad(known);
  saveStatus.render(saving());
}

function showLoading({ loading, failed }) {
  setVisible(dom.tripLoading, loading);
  setVisible(dom.tripLoadError, failed);
  const isThere = !loading && !failed;
  setVisible(dom.tripMenu, isThere);
  setVisible(dom.tripContent, isThere);
  setVisible(dom.addTripDayButton, isThere);
}

/** From a link, or as it was left; a day that is gone selects nothing. */
function selectLinkedDay() {
  const day = trip().days.find(({ id }) => id === state.openDayId);
  // The rider has selected it, perhaps with a hotel or stop, while the trip was read again.
  if (day && selectedInTrip().dayId === day.id) return;
  selectInTrip({ dayId: day?.id ?? '' });
}

function showLoaded() {
  showLoading({ loading: false, failed: false });
  render();
}

async function load() {
  const tripId = shownId();
  const known = isLoaded();
  showLoading({ loading: !known, failed: false });
  if (known) render();
  const { answer, status } = await holdTrip(tripId);
  if (shownId() !== tripId) return;
  if (answer || known) {
    showLoaded();
    selectLinkedDay();
  } else if (status === NOT_FOUND) {
    toast(t('errors.collectionNotFound'), { type: 'error' });
    dropTrip(tripId);
  } else {
    showLoading({ loading: false, failed: true });
  }
}

function resetPanel() {
  stopAskingForRoutes();
  leaveWeather();
  leaveClosures();
  leaveRainMap();
  leaveRoad();
  leaveRiddenRoads();
  clearTripMap();
  closeTripMenus();
  saveStatus.clear();
  clearHead();
  foldHints();
  forgetNews();
  removeNotice();
  hideElement(dom.tripContent);
  forgetSelection();
}

const frame = createPanelFrame({
  panel: dom.tripPanel,
  title: dom.tripTitle,
  onLeave(tripId) {
    saveNow(tripId);
    resetPanel();
  },
  focusRow: focusCard,
});
const { shownId } = frame;

/** Opens it over the list, with one Back step; `state.openDayId` is selected. @param {string} tripId */
export async function openTripPanel(tripId) {
  resetPanel();
  // From a link, before or without the list.
  renderName(summaryOf(tripId)?.name ?? t('trip.heading'));
  frame.show(tripId);
  await load();
}

whenAnnounced(TRIP_CHANGED, () => {
  if (!shownId()) return;
  if (isLoaded()) {
    showLoaded();
    return;
  }
  // Gone, and with it what a dialog is about.
  closeAllModals();
  frame.close();
});
whenAnnounced(TRIP_SELECTED, () => {
  if (!isLoaded()) return;
  askForRoutes();
  showSelection();
  markSelectedOnMap();
  const known = readTrip();
  askForClosures(known);
  offerRainMap(known);
  // What the rain map had shown of the day before counts no more.
  renderHints(known);
  saySelectedDay(known);
  showRoad(known);
});
whenAnnounced(WEATHER_CHANGED, () => {
  if (!isLoaded()) return;
  const known = readTrip();
  renderHints(known);
  renderDays();
  showFound(known);
  showRoad(known);
});
whenAnnounced(OFFLINE_CHANGED, () => {
  if (isLoaded()) showLoaded();
});

setupHead();
setupDays();
setupHints({ render });
setupIdeas();
dom.addTripDayButton.addEventListener('click', addDayAtEnd);
setupTripMenus({ close: frame.close });
dom.closeTripButton.addEventListener('click', frame.close);
dom.retryTripButton.addEventListener('click', load);
