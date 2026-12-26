// What belongs to no day: ideas, and bookings still to cancel.
import { ideaToStop } from '../lib/tripChanges.js';
import { proposed } from '../lib/tripOperations.js';
import * as i18n from './i18n.js';
import { createTextSpan, setVisible } from './dom.js';
import * as dom from './tripDom.js';
import { createActionButton, createGroup, createTextAction } from './tripElements.js';
import { openIdeaDialog } from './tripForms.js';
import { showItems } from './keyedList.js';
import { placeIn } from './tripPlaces.js';
import { openStay } from './tripScreens.js';
import { selectInTrip } from './tripSelection.js';
import { askForDay } from './tripStopActions.js';
import { trip } from './tripStore.js';
import { applyChange } from './tripTalk.js';

const t = i18n.t;

const hasPlace = ({ lat }) => lat !== undefined;

const findIdea = (ideaId) => trip()?.ideas.find(({ id }) => id === ideaId);

/** Asks for the day, and makes a stop of the idea there. @param {{ ideaId: string }} tapped */
export async function putIntoDay({ ideaId }) {
  const dayId = await askForDay({ message: findIdea(ideaId).name });
  const idea = findIdea(ideaId);
  if (!dayId || !idea) return;
  const operation = ideaToStop(trip(), { ideaId, dayId, index: placeIn(dayId, idea) });
  if (applyChange(operation, { label: t('trip.did.stopAdded') })) {
    selectInTrip({ dayId, stopId: ideaId });
  }
}

function confirmCancelled({ dataset: { stayId } }) {
  const { name } = trip().stays.find(({ id }) => id === stayId);
  applyChange(proposed(trip(), { kind: 'changeStay', stayId, changes: { status: 'cancelled' } }), {
    label: t('trip.did.stay', { place: name || t('stay.unnamed') }),
  });
}

/** @type {Record<string, (button: HTMLElement) => unknown>} */
const ACTIONS = {
  'edit-idea': ({ dataset: { ideaId } }) => openIdeaDialog(ideaId),
  'idea-to-day': ({ dataset: { ideaId } }) => putIntoDay({ ideaId }),
  'open-stay': ({ dataset: { stayId } }) => openStay({ stayId }),
  'stay-cancelled': confirmCancelled,
};

function createIdeaRow(idea) {
  const ids = { ideaId: idea.id };
  const main = createActionButton({ action: 'edit-idea', ids, className: 'trip-row-main' });
  const text = document.createElement('span');
  text.className = 'trip-row-text';
  const meta = idea.note.trim() || (hasPlace(idea) ? '' : t('trip.ideaNoPlace'));
  text.append(createTextSpan('trip-stop-name', idea.name));
  if (meta) text.append(' ', createTextSpan('trip-row-meta', meta));
  main.append(text);
  const row = document.createElement('li');
  row.className = 'trip-idea';
  row.dataset.testid = 'trip-idea';
  row.append(main);
  if (hasPlace(idea)) {
    row.append(createTextAction({ action: 'idea-to-day', ids, label: t('trip.ideaToDay') }));
  }
  return row;
}

function createToCancelRow({ id, name }) {
  const row = document.createElement('li');
  row.className = 'trip-idea';
  row.dataset.testid = 'trip-to-cancel';
  const ids = { stayId: id };
  row.append(
    createTextSpan('trip-stop-name', name || t('stay.unnamed')),
    createGroup({ className: 'trip-night-actions' }, [
      createTextAction({ action: 'open-stay', ids, label: t('stay.details') }),
      createTextAction({ action: 'stay-cancelled', ids, label: t('stay.isCancelled') }),
    ]),
  );
  return row;
}

export function renderIdeas() {
  const { ideas, stays } = trip();
  const toCancel = stays.filter(({ status }) => status === 'toCancel');
  setVisible(dom.tripIdeas, ideas.length > 0);
  setVisible(dom.tripToCancel, toCancel.length > 0);
  showItems(
    dom.tripIdeaList,
    ideas.map((idea) => ({ key: idea.id, look: idea, create: () => createIdeaRow(idea) })),
  );
  showItems(
    dom.tripToCancelList,
    toCancel.map((stay) => ({
      key: stay.id,
      look: stay.name,
      create: () => createToCancelRow(stay),
    })),
  );
}

export function setupIdeas() {
  dom.addTripIdeaButton.addEventListener('click', () => openIdeaDialog());
  for (const list of [dom.tripIdeaList, dom.tripToCancelList]) {
    list.addEventListener('click', ({ target }) => {
      const button = target.closest('[data-action]');
      if (button) ACTIONS[button.dataset.action](button);
    });
  }
}
