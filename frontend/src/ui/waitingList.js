// The photos of the open trip that wait on this device, by their days, and how they get to their rides.
import { nextToSend, refusalOf, rideOfPhoto, waitingByDay } from '../lib/photoWaiting.js';
import * as i18n from './i18n.js';
import { setVisible } from './dom.js';
import { addPhotoToRide } from './imageUpload.js';
import { OFFLINE_CHANGED, whenAnnounced } from './events.js';
import { showItems } from './keyedList.js';
import { offline } from './offlineState.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { tripTitle } from './tripDom.js';
import { createGroup, createParagraph } from './tripElements.js';
import { roadWords } from './tripSentences.js';
import { scheduleUndoable } from './undoableAction.js';
import { waitingList, waitingPhotos } from './waitingDom.js';
import { changePhotos, dropPhotos, keepPhotos, keptPhotos } from './waitingKept.js';

const t = i18n.t;

/** @typedef {import('../lib/photoWaiting.js').WaitingPhoto} WaitingPhoto */
/** @typedef {import('../lib/photoWaiting.js').WaitingDay & { rides: { id: string, createdAt: string }[] }} Row */

let isSending = false;
let redraw = async () => {};

/** @param {() => Promise<void>} listener */
export function whenChanged(listener) {
  redraw = listener;
}

/** A photo of a ride that is gone, or takes no more, waits as it did before. */
const withoutRide = ({ id, riderId, tripId, dayId, picture }) => ({
  id,
  riderId,
  tripId,
  dayId,
  picture,
});

/** What the ride, or this photo, was refused for; those concerned wait again. @param {WaitingPhoto} photo @param {'ride' | 'photo'} refusal */
const takeBack = (photo, refusal) =>
  changePhotos(
    keptPhotos()
      .filter(({ id, tourId }) => (refusal === 'ride' ? tourId === photo.tourId : id === photo.id))
      .map(withoutRide),
  );

/** @param {WaitingPhoto} photo @returns {Promise<string>} what went wrong, '' if it is on its ride */
async function send(photo) {
  try {
    await addPhotoToRide({ file: photo.picture, tourId: photo.tourId, imageId: photo.id });
    return '';
  } catch (error) {
    console.warn(error);
    return error.message;
  }
}

/** One after the other; each leaves this device only after the server has it. */
async function sendAll({ onProblem }) {
  let added = 0;
  for (let photo = nextToSend(keptPhotos()); photo; photo = nextToSend(keptPhotos())) {
    const problem = await send(photo);
    if (problem) {
      onProblem(problem);
      const refusal = refusalOf(problem);
      if (refusal === 'later') return added;
      await takeBack(photo, refusal);
    } else {
      await dropPhotos([photo]);
      added += 1;
    }
    await redraw();
  }
  return added;
}

/**
 * Sends what was given to a ride; what is left goes on when the network is back, or the trip opens again.
 *
 * @param {{ onProblem?: (message: string) => void }} [listener] for the rider who has just asked for it
 */
export async function sendPhotos({ onProblem = () => {} } = {}) {
  if (isSending || offline.since()) return;
  isSending = true;
  try {
    await redraw();
    const added = await sendAll({ onProblem });
    if (added > 0) toast(t('waiting.added', { count: added }), { type: 'success' });
  } catch (error) {
    console.warn(error);
  } finally {
    isSending = false;
    await redraw();
  }
}

// A session that ended has its own message, with the button to sign in.
function sayProblem(message) {
  if (state.user) toast(i18n.tApi(message), { type: 'error' });
}

/** @param {Row} row */
async function addToRide({ photos, rides }) {
  const given = photos.map((photo) => ({
    // One that was given to a ride before may be there already.
    tourId: rideOfPhoto({ rides, takenAtMs: photo.picture.lastModified }).id,
    ...photo,
  }));
  // Without the note a page that is closed now would ask again, and nothing is there twice.
  await changePhotos(given).catch((error) => console.warn(error));
  await sendPhotos({ onProblem: sayProblem });
}

/** @param {Row} row */
async function discard({ photos }) {
  await dropPhotos(photos);
  await redraw();
  scheduleUndoable({
    message: t('waiting.discarded', { count: photos.length }),
    commit: () => {},
    revert: async () => {
      try {
        await keepPhotos(photos);
      } catch (error) {
        console.warn(error);
        toast(t('waiting.noSpace'), { type: 'error' });
      }
      await redraw();
    },
  });
}

const textId = ({ dayId }) => `waiting-text-${dayId}`;

function createButton({ testId, className, describedBy, onClick }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `btn ${className} waiting-btn`;
  button.dataset.testid = testId;
  button.setAttribute('aria-describedby', describedBy);
  button.addEventListener('click', () => {
    // Not `disabled` meanwhile, which would take the focus away.
    if (!isSending) onClick();
  });
  return button;
}

/** @param {Row} row as it is by now, for the buttons */
function createRow(row) {
  const { dayId } = row;
  const current = () => rowsOf(shown).find((other) => other.dayId === dayId);
  const text = createParagraph({ className: 'waiting-text', text: '' });
  text.id = textId(row);
  const add = createButton({
    testId: 'waiting-add',
    className: 'btn-primary',
    describedBy: text.id,
    onClick: () => addToRide(current()),
  });
  const throwAway = createButton({
    testId: 'waiting-discard',
    className: 'btn-secondary',
    describedBy: text.id,
    onClick: () => discard(current()),
  });
  const element = document.createElement('li');
  element.className = 'waiting-day';
  element.dataset.testid = 'waiting-day';
  element.append(text, createGroup({ className: 'waiting-actions' }, [add, throwAway]));
  return element;
}

const wordsOf = ({ number, photos: { length: count } }) =>
  number > 0
    ? roadWords().waitingPhotos({ count, number })
    : { text: t('waiting.noDay', { count }), action: '' };

/** @param {Element} element @param {Row} row */
function updateRow(element, row) {
  const [add, throwAway] = element.querySelectorAll('button');
  const { text, action } = wordsOf(row);
  element.querySelector('.waiting-text').textContent = text;
  add.textContent = action;
  setVisible(add, row.rides.length > 0);
  throwAway.textContent = t('waiting.discard');
  throwAway.setAttribute('aria-disabled', String(isSending));
  // Then needsNetwork.js says why it does nothing.
  if (!offline.since()) add.setAttribute('aria-disabled', String(isSending));
}

/** @param {import('./tripKnown.js').Known} known @returns {Row[]} */
function rowsOf({ trip, numbers }) {
  const createdAt = new Map(state.tours.map((tour) => [tour.id, tour.createdAt]));
  const ridesOf = (dayId) => trip.days.find(({ id }) => id === dayId)?.tourIds ?? [];
  const photos = keptPhotos().filter(({ tripId }) => tripId === trip.id);
  return waitingByDay({ photos, numbers }).map((day) => ({
    ...day,
    rides: ridesOf(day.dayId).map((id) => ({ id, createdAt: createdAt.get(id) ?? '' })),
  }));
}

/** @type {import('./tripKnown.js').Known} */
let shown;

/** @param {import('./tripKnown.js').Known} known */
export function showWaiting(known) {
  shown = known;
  const rows = rowsOf(known);
  const hadFocus = waitingPhotos.contains(document.activeElement);
  showItems(
    waitingList,
    rows.map((row) => ({
      key: row.dayId,
      create: () => createRow(row),
      update: (element) => updateRow(element, row),
    })),
  );
  setVisible(waitingPhotos, rows.length > 0);
  // The button that was pressed has gone with its row.
  if (hadFocus && !waitingPhotos.contains(document.activeElement)) {
    tripTitle.focus({ preventScroll: true });
  }
}

/** Once, when it is loaded (screens.js). */
export function setup() {
  window.addEventListener('online', () => sendPhotos());
  whenAnnounced(OFFLINE_CHANGED, () => sendPhotos());
}
