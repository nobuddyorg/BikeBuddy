// The menus of an open trip: of the trip itself, of a day and of a stop.
import { dayOffers } from '../lib/dayOffers.js';
import { activeDays } from '../lib/tripDays.js';
import { reverseTrip } from '../lib/tripTurning.js';
import * as i18n from './i18n.js';
import { setVisible } from './dom.js';
import * as dom from './tripDom.js';
import { editCollection } from './collectionForms.js';
import { askToDelete } from './collectionRemoval.js';
import { areAllToursKnown } from './knownRides.js';
import { localToday } from './localToday.js';
import { ridesWithPhotos } from './tripPhotos.js';
import { wirePanelMenu } from './panelMenu.js';
import { createRowMenu } from './rowMenu.js';
import * as rides from './ridesDom.js';
import { DAY_ACTIONS } from './tripDayActions.js';
import { openDefaultsDialog, openIdeaDialog } from './tripForms.js';
import { changeStart } from './tripPlaces.js';
import { state } from './state.js';
import { renderArchiveButton, toggleArchived } from './archiving.js';
import { copyTrip } from './tripCopy.js';
import { shareTrip } from './shareTrip.js';
import { focusCard } from './collectionsPage.js';
import {
  openTripCover,
  openTripCosts,
  openTripExport,
  openTripList,
  openTripPapers,
  toggleRiddenRoads,
} from './tripScreens.js';
import { findStop, STOP_ACTIONS } from './tripStopActions.js';
import { placeName } from './tripStopRow.js';
import { changeTrip, dropTrip, routes, trip } from './tripStore.js';
import { applyChange } from './tripTalk.js';

const t = i18n.t;

const LABELS = { rename: 'trip.did.name', describe: 'trip.did.description' };

/** By the name of what they do; days and stops offer only some of it. */
const DAY_ENTRIES = {
  note: dom.dayNoteButton,
  chooseRide: rides.dayChooseRideButton,
  mark: rides.dayMarkButton,
  earlier: dom.dayEarlierButton,
  later: dom.dayLaterButton,
  reverse: dom.dayReverseButton,
  loop: dom.dayLoopButton,
  split: dom.daySplitButton,
  join: dom.dayJoinButton,
  duplicate: dom.dayDuplicateButton,
  planB: dom.dayPlanBButton,
  movable: dom.dayMovableButton,
  transfer: dom.dayTransferButton,
  optional: dom.dayOptionalButton,
  skip: dom.daySkipButton,
  endHere: dom.dayEndHereButton,
  restore: dom.dayRestoreButton,
  nearby: dom.dayNearbyButton,
  suggestLoop: dom.daySuggestLoopButton,
  gpx: dom.dayGpxButton,
  toPlans: dom.dayToPlansButton,
  delete: dom.dayDeleteButton,
};
const STOP_ENTRIES = {
  earlier: dom.stopEarlierButton,
  later: dom.stopLaterButton,
  visit: dom.stopVisitButton,
  through: dom.stopThroughButton,
  filledUp: dom.stopFilledUpButton,
  toDay: dom.stopToDayButton,
  toIdeas: dom.stopToIdeasButton,
  remove: dom.stopRemoveButton,
};

const elsewhere = () => dom.tripTitle;
const dayMenu = createRowMenu({ menu: dom.tripDayMenu, elsewhere });
const stopMenu = createRowMenu({ menu: dom.tripStopMenu, elsewhere });

/** Before the panel shows something else. */
export function closeTripMenus() {
  dayMenu.close();
  stopMenu.close();
}

// Rows are drawn anew with every change, so the button is looked up again.
const buttonLike = ({ dataset: { action, dayId, stopId } }) => {
  const id = stopId ? `[data-stop-id="${stopId}"]` : `[data-day-id="${dayId}"]`;
  return () => dom.tripDays.querySelector(`[data-action="${action}"]${id}`);
};

/** @param {Record<string, HTMLElement>} entries @param {Set<string>} offered */
function showOffered(entries, offered) {
  for (const [name, entry] of Object.entries(entries)) setVisible(entry, offered.has(name));
}

const press = (entry, isOn) => entry.setAttribute('aria-pressed', String(isOn));

/** @param {HTMLElement} button with the `data-day-id` it is about */
export function openDayMenu(button) {
  const { dayId } = button.dataset;
  const day = trip().days.find(({ id }) => id === dayId);
  const { route } = routes().get(dayId) ?? {};
  showOffered(DAY_ENTRIES, dayOffers(trip(), { dayId, route, today: localToday() }));
  press(dom.dayTransferButton, day.transfer === true);
  press(dom.dayOptionalButton, day.optional === true);
  dayMenu.open({
    about: dayId,
    label: button.getAttribute('aria-label'),
    anchor: button.getBoundingClientRect(),
    opener: buttonLike(button),
  });
}

/** @returns {Set<string>} what a stop can do where it is */
function stopOffers({ day, index, stop }) {
  const isOnlyDay = activeDays(trip()).every(({ id }) => id === day.id);
  const offers = {
    earlier: index > 0,
    later: index < day.stops.length - 1,
    visit: !stop.through,
    through: true,
    filledUp: trip().defaults.fuelRangeKm !== undefined || stop.filledUp === true,
    toDay: !isOnlyDay,
    toIdeas: true,
    remove: true,
  };
  return new Set(Object.keys(offers).filter((name) => offers[name]));
}

/** @param {HTMLElement} button with the `data-day-id` and `data-stop-id` it is about */
export function openStopMenu(button) {
  const { stopId } = button.dataset;
  const found = findStop(stopId);
  showOffered(STOP_ENTRIES, stopOffers(found));
  press(dom.stopThroughButton, found.stop.through === true);
  press(dom.stopFilledUpButton, found.stop.filledUp === true);
  stopMenu.open({
    about: stopId,
    label: t('trip.stopMenuAria', { name: placeName(found.stop) }),
    anchor: button.getBoundingClientRect(),
    opener: buttonLike(button),
  });
}

/** Each entry closes its menu first, so that a dialog gives the focus back to the row. */
function wireEntries({ menu, entries, actions }) {
  for (const [name, entry] of Object.entries(entries)) {
    entry.addEventListener('click', () => {
      const about = menu.about();
      menu.close();
      actions[name](about);
    });
  }
}

const editTrip = () =>
  editCollection({
    collection: trip(),
    change: (operation) => applyChange(operation, { label: t(LABELS[operation.kind]) }),
  });

const turnTrip = () => applyChange(reverseTrip(trip()), { label: t('trip.did.reversed') });

function renderTripMenu() {
  setVisible(dom.riddenRoadsButton, state.tours.length > 0 || !areAllToursKnown());
  setVisible(dom.chooseTripCoverButton, ridesWithPhotos(trip()).length > 0);
  renderArchiveButton(dom.archiveTripButton, trip());
}

/** @param {{ close: () => void }} panel */
export function setupTripMenus({ close }) {
  const deleteTrip = () =>
    askToDelete({
      title: t('trip.deleteTitle'),
      message: t('trip.deleteMessage', { name: trip().name }),
      deleted: t('trip.deleted'),
      close,
      drop: dropTrip,
      focusRow: focusCard,
    });
  // Before the menu itself hears of the tap.
  dom.tripMenuButton.addEventListener('click', renderTripMenu);
  wirePanelMenu({
    trigger: dom.tripMenuButton,
    menu: dom.tripMenuList,
    container: dom.tripMenu,
    actions: [
      [dom.editTripButton, editTrip],
      [dom.chooseTripCoverButton, openTripCover],
      [dom.tripStartButton, changeStart],
      [dom.tripDefaultsButton, openDefaultsDialog],
      [dom.reverseTripButton, turnTrip],
      [dom.newTripIdeaButton, () => openIdeaDialog()],
      [dom.tripListButton, openTripList],
      [dom.tripCostsButton, openTripCosts],
      [dom.tripPapersButton, openTripPapers],
      [dom.riddenRoadsButton, toggleRiddenRoads],
      [dom.copyTripButton, () => copyTrip(state.openCollectionId)],
      [dom.shareTripButton, shareTrip],
      [dom.exportTripButton, openTripExport],
      [
        dom.archiveTripButton,
        () => toggleArchived({ document: trip(), change: changeTrip, close }),
      ],
      [dom.deleteTripButton, deleteTrip],
    ],
  });
  wireEntries({ menu: dayMenu, entries: DAY_ENTRIES, actions: DAY_ACTIONS });
  wireEntries({ menu: stopMenu, entries: STOP_ENTRIES, actions: STOP_ACTIONS });
}
