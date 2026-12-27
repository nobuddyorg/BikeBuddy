// Photos that wait on this device until their day has a ride to hang on: at most 30, never sent before the
// rider says so. The rows of an open trip and the sending, waitingList.js, load once one waits.
import { planWaiting } from '../lib/photoWaiting.js';
import * as i18n from './i18n.js';
import { hideElement } from './dom.js';
import { lazily } from './screens.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { roadWords } from './tripSentences.js';
import { waitingPhotoInput, waitingPhotos } from './waitingDom.js';
import {
  dropPhotosOfDeletedTrips,
  keepPhotos,
  keptPhotos,
  loadPhotos,
  newPhoto,
} from './waitingKept.js';

const t = i18n.t;

// Long enough for three sentences.
const FIRST_NOTICE_MS = 12_000;

/** What is drawn now; undefined while no trip is open. @type {import('./tripKnown.js').Known | undefined} */
let shown;
let isLoaded = Promise.resolve();

const loadList = lazily(async () => {
  const list = await import('./waitingList.js');
  list.whenChanged(draw);
  return list;
});

async function draw() {
  if (!shown) return;
  if (keptPhotos().every(({ tripId }) => tripId !== state.openCollectionId)) {
    hideElement(waitingPhotos);
    return;
  }
  const { showWaiting } = await loadList();
  if (shown) showWaiting(shown);
}

/** A page that was closed in the middle goes on with what the rider had asked for. */
async function goOnSending() {
  if (keptPhotos().some(({ tourId }) => tourId)) (await loadList()).sendPhotos();
}

async function load() {
  await loadPhotos();
  await draw();
  await goOnSending();
  await dropPhotosOfDeletedTrips();
}

/** How many wait for which day, and the button once it has a ride. Called on each drawing of the open trip. @param {import('./tripKnown.js').Known} known */
export function showWaitingPhotos(known) {
  const isOpening = !shown;
  shown = known;
  if (isOpening) {
    isLoaded = load().catch((error) => console.warn(error)); // storage may be blocked
    return;
  }
  draw().catch((error) => console.warn(error));
}

/** For the panel that closes. */
export function leaveWaitingPhotos() {
  shown = undefined;
  hideElement(waitingPhotos);
}

/** Asks the phone for pictures, which are then kept for the day. @param {{ dayId: string }} day */
export function choosePhotos({ dayId }) {
  Object.assign(waitingPhotoInput.dataset, { dayId, tripId: state.openCollectionId });
  waitingPhotoInput.click();
}

/** What is said once photos wait: which day for, and where they are if these are the first. */
function sayWaiting({ dayId, isFirst }) {
  const count = keptPhotos().filter((photo) => photo.dayId === dayId).length;
  const number = shown?.numbers.get(dayId);
  if (count === 0 || !number) return;
  const { text } = roadWords().waitingPhotos({ count, number });
  if (isFirst) toast(`${text} ${t('waiting.hint')}`, { durationMs: FIRST_NOTICE_MS });
  else toast(text, { type: 'success' });
}

/** Asks the browser to spare them when it needs room; it may say no. */
async function askToSpare() {
  await navigator.storage?.persist?.();
}

async function keepChosen({ files, tripId, dayId }) {
  await isLoaded;
  const waitingCount = keptPhotos().length;
  const { files: pictures, problems } = planWaiting({ files, waitingCount });
  if (problems.length > 0) {
    toast(problems.map(({ key, params }) => t(key, params)).join(' '), { type: 'error' });
  }
  if (pictures.length === 0) return;
  try {
    await keepPhotos(pictures.map((picture) => newPhoto({ tripId, dayId, picture })));
  } catch (error) {
    console.warn(error);
    toast(t('waiting.noSpace'), { type: 'error' });
  }
  // First, as the rows may still have to load.
  if (keptPhotos().length > waitingCount) sayWaiting({ dayId, isFirst: waitingCount === 0 });
  await draw();
  if (waitingCount === 0) await askToSpare();
}

waitingPhotoInput.addEventListener('change', () => {
  const { tripId, dayId } = waitingPhotoInput.dataset;
  const files = [...waitingPhotoInput.files];
  waitingPhotoInput.value = ''; // lets the same picture be chosen again
  keepChosen({ files, tripId, dayId }).catch((error) => console.warn(error));
});
