// The menus of an open trip: of the trip itself, of a day and of a stop.
import { removeDay } from '../lib/tripBlocks.js';
import { moveStop } from '../lib/tripChanges.js';
import { dayNumbers, routedDays } from '../lib/tripDays.js';
import { reverseTrip } from '../lib/tripTurning.js';
import * as i18n from './i18n.js';
import * as dom from './tripDom.js';
import { editCollection } from './collectionForms.js';
import { askToDelete } from './collectionRemoval.js';
import { wirePanelMenu } from './panelMenu.js';
import { createRowMenu } from './rowMenu.js';
import { state } from './state.js';
import { askChoice } from './tripChoice.js';
import { copyDayToPlans, copyTrip, downloadDay } from './tripCopy.js';
import { focusTripRow } from './tripRows.js';
import { openTripExport } from './tripScreens.js';
import { dropTrip, trip } from './tripStore.js';
import { applyChange } from './tripTalk.js';

const t = i18n.t;

const LABELS = { rename: 'trip.did.name', describe: 'trip.did.description' };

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

/**
 * Still to come: everything but "Delete day", and which entries a day offers.
 *
 * @param {HTMLElement} button with the `data-day-id` it is about
 */
export function openDayMenu(button) {
  const { dayId } = button.dataset;
  dayMenu.open({
    about: dayId,
    label: t('trip.dayMenuAria', { number: dayNumbers(trip()).get(dayId) }),
    anchor: button.getBoundingClientRect(),
    opener: buttonLike(button),
  });
}

/**
 * Still to come: everything but "Move to another day".
 *
 * @param {HTMLElement} button with the `data-day-id` and `data-stop-id` it is about
 */
export function openStopMenu(button) {
  const { dayId, stopId } = button.dataset;
  const stop = trip()
    .days.flatMap(({ stops }) => stops)
    .find(({ id }) => id === stopId);
  stopMenu.open({
    about: { dayId, stopId },
    label: t('trip.stopMenuAria', { name: stop.name }),
    anchor: button.getBoundingClientRect(),
    opener: buttonLike(button),
  });
}

function deleteDay() {
  const dayId = dayMenu.about();
  const number = dayNumbers(trip()).get(dayId);
  dayMenu.close();
  applyChange(removeDay(trip(), { dayId }), { label: t('trip.did.dayDeleted', { number }) });
}

/** Closes the menu first. @param {(dayId: string) => unknown} action about the day it is open for */
function withDay(action) {
  const dayId = dayMenu.about();
  dayMenu.close();
  action(dayId);
}

async function moveStopToDay() {
  const { dayId, stopId } = stopMenu.about();
  stopMenu.close();
  const numbers = dayNumbers(trip());
  const toDayId = await askChoice({
    title: t('trip.whichDay'),
    choices: routedDays(trip())
      .filter(({ id }) => id !== dayId)
      .map(({ id }) => ({ value: id, label: t('trip.day', { number: numbers.get(id) }) })),
  });
  if (!toDayId || !trip()) return;
  const index = trip().days.find(({ id }) => id === toDayId)?.stops.length ?? 0;
  applyChange(moveStop(trip(), { stopId, toDayId, index }), { label: t('trip.did.stopMoved') });
}

const editTrip = () =>
  editCollection({
    collection: trip(),
    change: (operation) => applyChange(operation, { label: t(LABELS[operation.kind]) }),
  });

const turnTrip = () => applyChange(reverseTrip(trip()), { label: t('trip.did.reversed') });

/** @param {{ close: () => void }} panel */
export function setupTripMenus({ close }) {
  const deleteTrip = () =>
    askToDelete({
      title: t('trip.deleteTitle'),
      message: t('trip.deleteMessage', { name: trip().name }),
      deleted: t('trip.deleted'),
      close,
      drop: dropTrip,
      focusRow: focusTripRow,
    });
  wirePanelMenu({
    trigger: dom.tripMenuButton,
    menu: dom.tripMenuList,
    container: dom.tripMenu,
    actions: [
      [dom.editTripButton, editTrip],
      [dom.reverseTripButton, turnTrip],
      [dom.copyTripButton, () => copyTrip(state.openCollectionId)],
      [dom.exportTripButton, openTripExport],
      [dom.deleteTripButton, deleteTrip],
    ],
  });
  dom.dayGpxButton.addEventListener('click', () => withDay(downloadDay));
  dom.dayToPlansButton.addEventListener('click', () => withDay(copyDayToPlans));
  dom.dayDeleteButton.addEventListener('click', deleteDay);
  dom.stopToDayButton.addEventListener('click', moveStopToDay);
}
