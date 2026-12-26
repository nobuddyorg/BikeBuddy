// The dialog behind each entry of "Take along": what is in it, whether the home is, and how far it is. What is
// to be made comes from the entry's own module.
import * as i18n from './i18n.js';
import { hideElement, isHidden, setVisible, showElement } from './dom.js';
import { onceAtATime, showProblem } from './dialogTalk.js';
import * as dom from './lookBackDom.js';
import { closeModal, openModal } from './modal.js';
import { readRides } from './lookBackData.js';
import { fetchFile, readInTurn, tourIdsOf } from './rideFiles.js';
import { radiusOptions } from './shareChoices.js';

/** @typedef {import('./rideFiles.js').Source} Source */
/**
 * @typedef {{
 *   hidesHome: boolean, radiusKm: number, format: string, signal: AbortSignal,
 *   load: <S extends Source>(sources: S[]) => Promise<{ files: { source: S, blob: Blob }[], missing: S[] }>,
 *   tellProgress: (progress: { share: number, text: string }) => void,
 * }} Making `format` of a video; `load` keeps what it has read until the dialog closes, and rejects once
 *   this is not wanted any more
 */
/**
 * @typedef {{
 *   title: string, text: string, content: string[], action: string, homeInFiles?: boolean, isVideo?: boolean,
 *   make: (making: Making) => Promise<Made>, onClose?: () => void,
 * }} Wanted `homeInFiles`: the home cannot be hidden, and the dialog says so; `isVideo`: it is made on the
 *   canvas of the dialog, in the format that is chosen
 */
/**
 * @typedef {{
 *   status?: string, missing?: string[], problem?: string,
 *   files?: { label: string, handOver: () => unknown }[],
 * }} Made what is said of it; `missing`: what it had to be made without; `problem`: why there is none;
 *   `files`: a button for each that waits for a tap
 */

const t = i18n.t;
const MOST_NAMES = 5;

/** @type {Wanted | undefined} */
let wanted;
/** Aborted once the rider cancels or the dialog closes. */
let making = new AbortController();
/** What was read since the dialog opened. @type {Map<string, Blob>} */
let known = new Map();

const isMaking = () => !isHidden(dom.makeProgress);
const keyOf = ({ tourId, imageId = '' }) => `${tourId}/${imageId}`;

function showHome() {
  const { homeInFiles = false } = wanted;
  const hidesHome = !homeInFiles && dom.makeHideHome.checked;
  setVisible(dom.makeHome, !homeInFiles);
  setVisible(dom.makeHomeRadiusField, hidesHome);
  if (homeInFiles) dom.makeHomeHint.textContent = t('takeAlong.homeInFiles');
  else if (hidesHome)
    dom.makeHomeHint.textContent = `${t('takeAlong.homeHidden')} ${t('share.hideHomeHint')}`;
  else dom.makeHomeHint.textContent = t('takeAlong.homeShown');
}

/** @type {Making['tellProgress']} */
function tellProgress({ share, text }) {
  const percent = String(Math.round(100 * share));
  dom.makeProgressText.textContent = text;
  dom.makeProgressDone.style.width = `${percent}%`;
  dom.makeProgressBar.setAttribute('aria-valuenow', percent);
}

/** Before the first file, there is nothing to say of any. */
const forgetProgress = () => tellProgress({ share: 0, text: '' });

async function load(sources, signal) {
  const files = known;
  const missingYet = sources.filter((source) => !files.has(keyOf(source)));
  const total = sources.length;
  let done = total - missingYet.length;
  const tell = () => {
    if (total === 0) return;
    tellProgress({ share: done / total, text: t('takeAlong.loading', { done, total }) });
  };
  tell();
  await readRides(tourIdsOf(missingYet));
  const missing = await readInTurn({
    sources: missingYet,
    signal,
    async read(source) {
      files.set(keyOf(source), await fetchFile(source, signal));
      done += 1;
      tell();
    },
  });
  signal.throwIfAborted();
  return {
    files: sources.flatMap((source) => {
      const blob = files.get(keyOf(source));
      return blob ? [{ source, blob }] : [];
    }),
    missing,
  };
}

/** All of them would fill the screen without a network. @param {string[]} names */
function missingText(names) {
  if (names.length === 0) return '';
  const more = names.length > MOST_NAMES ? ' …' : '';
  return t('takeAlong.missing', { names: names.slice(0, MOST_NAMES).join(', ') + more });
}

function createFileButton({ label, handOver }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `btn btn-full ${wanted.isVideo ? 'btn-primary' : 'btn-secondary'}`;
  button.textContent = label;
  button.addEventListener('click', async () => {
    try {
      await handOver();
    } catch (error) {
      console.error(error);
      showProblem(dom.makeError, t('takeAlong.failed'));
    }
  });
  return button;
}

/** @param {Made} made */
function show({ status = '', missing = [], problem = '', files = [] }) {
  dom.makeStatus.textContent = [status, missingText(missing)].filter(Boolean).join(' ');
  showProblem(dom.makeError, problem);
  dom.makeFiles.replaceChildren(...files.map(createFileButton));
}

/** A video needs the room, and shows itself while it is made. @param {boolean} isShown */
function showCanvas(isShown) {
  setVisible(dom.makeCanvas, isShown);
  setVisible(dom.makeForm, !isShown);
}

/** What is being made would not follow a change. @param {boolean} areOpen */
function openChoices(areOpen) {
  for (const field of dom.makeForm.querySelectorAll('input, select')) field.disabled = !areOpen;
}

function start() {
  // Said once: the numbers beside the bar change too often to be read out.
  show({ status: t('lookBack.loading') });
  forgetProgress();
  openChoices(false);
  showElement(dom.makeProgress);
  dom.makeCanvas.classList.toggle('is-running', wanted.isVideo);
  if (!wanted.isVideo) return;
  showCanvas(true);
  dom.cancelMakeButton.focus();
}

function end() {
  hideElement(dom.makeProgress);
  dom.makeCanvas.classList.remove('is-running');
  openChoices(true);
}

/** @param {Made} made */
function showMade(made) {
  end();
  show(made);
  if (made.files) dom.makeFiles.firstElementChild.focus();
  else if (wanted.isVideo) backToChoices();
}

function backToChoices() {
  showCanvas(false);
  dom.makeButton.focus();
}

const choices = () => ({
  hidesHome: dom.makeHideHome.checked,
  radiusKm: Number(dom.makeHomeRadius.value),
  format: dom.makeForm.elements.namedItem('video-format').value,
});

/** Rejects then, whatever is still on its way. @param {AbortSignal} signal */
const whenAborted = (signal) =>
  new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });

async function make() {
  making = new AbortController();
  const { signal } = making;
  const asked = { ...choices(), signal, tellProgress, load: (sources) => load(sources, signal) };
  start();
  try {
    showMade(await Promise.race([wanted.make(asked), whenAborted(signal)]));
  } catch (error) {
    if (signal.aborted) return;
    console.error(error);
    showMade({ problem: t('takeAlong.failed') });
  }
}

function cancel() {
  making.abort();
  end();
  show({});
  backToChoices();
}

function close() {
  making.abort();
  known = new Map();
  const { onClose } = wanted;
  wanted = undefined;
  closeModal(dom.makeModal);
  end();
  show({});
  // It holds a whole picture of a phone's memory.
  dom.makeCanvas.width = 0;
  onClose?.();
}

function createEntry(text) {
  const entry = document.createElement('li');
  entry.textContent = text;
  return entry;
}

/** @param {Wanted} next */
export function openMakeDialog(next) {
  wanted = next;
  const { title, text, content, action, isVideo = false } = next;
  dom.makeForm.reset();
  dom.makeTitle.textContent = title;
  dom.makeText.textContent = text;
  dom.makeContent.replaceChildren(...content.map(createEntry));
  dom.makeButton.textContent = action;
  dom.makeHomeRadius.replaceChildren(...radiusOptions());
  setVisible(dom.makeFormats, isVideo);
  setVisible(dom.makeKeepOpen, isVideo);
  showCanvas(false);
  showHome();
  openModal(dom.makeModal, close);
}

const makeOnce = onceAtATime(dom.makeButton, make);
dom.makeForm.addEventListener('submit', (event) => {
  event.preventDefault();
  makeOnce();
});
dom.makeForm.addEventListener('change', () => {
  showHome();
  // What was made is another one by now.
  show({});
});
dom.cancelMakeButton.addEventListener('click', cancel);
dom.closeMakeButton.addEventListener('click', close);
dom.makeModal.addEventListener('click', ({ target }) => {
  // Beside it by accident, what is being made would be lost.
  if (target === dom.makeModal && !isMaking()) close();
});
