import { initialFocusIndex } from '../lib/layout.js';
import { appLayout, showElement, hideElement } from './dom.js';
import { pushLayer, releaseLayer } from './router.js';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea, select, [tabindex]:not([tabindex="-1"])';

const isShown = (element) => element.offsetParent !== null;

// Topmost last: Escape and the focus trap act on the dialog on top, and each level returns focus
// to its own opener and takes back its own history entry.
const openModals = [];

// Also for a screen reader that ignores aria-modal.
const shieldPage = () => {
  appLayout.inert = openModals.length > 0;
};

// onHistoryClose runs when Back or the end of the session closes this modal, for callers with their own close cleanup.
export function openModal(modal, onHistoryClose = () => closeModal(modal)) {
  if (openModals.some((entry) => entry.modal === modal)) return;
  openModals.push({ modal, returnFocus: document.activeElement ?? document.body, onHistoryClose });
  document.body.classList.add('modal-open');
  shieldPage();
  // The one opened last lies on top, wherever each stands in the page.
  modal.style.zIndex = `calc(var(--z-dialog) + ${openModals.length})`;
  showElement(modal);
  const focusables = [...modal.querySelectorAll(FOCUSABLE)];
  const preferred = focusables.slice(initialFocusIndex(focusables.length));
  (preferred.find(isShown) ?? focusables.find(isShown) ?? modal).focus();
  pushLayer(onHistoryClose);
}

export function closeModal(modal) {
  hideElement(modal);
  const index = openModals.findIndex((entry) => entry.modal === modal);
  if (index === -1) return;
  const [entry] = openModals.splice(index, 1);
  // First, as what is to get the focus back lies there.
  shieldPage();
  if (openModals.length === 0) document.body.classList.remove('modal-open');
  entry.returnFocus.focus();
  releaseLayer(entry.onHistoryClose);
}

/** Closes the dialog on top, with its own cleanup. */
export const closeTopModal = () => openModals.at(-1)?.onHistoryClose();

/** Closes every open dialog, each with its own cleanup, from the top one down. */
export function closeAllModals() {
  [...openModals].reverse().forEach((entry) => entry.onHistoryClose());
}

export const openModalCount = () => openModals.length;

export const currentOpenModal = () => openModals.at(-1)?.modal ?? null;

export function trapFocus(event, modal) {
  // Beside a dialog that is a place of the phone's bar, the bar is there too.
  if (event.key !== 'Tab' || modal.ariaModal === 'false') return;
  const focusables = [...modal.querySelectorAll(FOCUSABLE)].filter(isShown);
  if (focusables.length === 0) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  // A button disabled while it had the focus leaves it on the page behind the dialog.
  if (!modal.contains(document.activeElement)) {
    event.preventDefault();
    first.focus();
    return;
  }
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

export function wireModalClose({ modal, closeButton, onClose }) {
  closeButton.addEventListener('click', onClose);
  modal.addEventListener('click', (event) => {
    if (event.target === modal) onClose();
  });
}

export function wireDropzone({ zone, input, onFiles }) {
  input.addEventListener('change', () => {
    onFiles(Array.from(input.files));
    input.value = ''; // lets the same file be chosen again
  });
  // The input's own click bubbles here; re-clicking it would be blocked as programmatic.
  zone.addEventListener('click', (event) => {
    if (event.target !== input) input.click();
  });
  zone.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    input.click();
  });
  zone.addEventListener('dragover', (event) => {
    event.preventDefault();
    zone.classList.add('dragover');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
  zone.addEventListener('drop', (event) => {
    event.preventDefault();
    zone.classList.remove('dragover');
    onFiles(Array.from(event.dataTransfer.files));
  });
}

/** Files dropped anywhere on the page but on a field of their own; without this the browser leaves the page for them. */
export function wirePageDrop({ takesFiles, onFiles }) {
  const { classList } = document.body;
  // A picture dragged from the page itself counts as a file too.
  let isFromPage = false;
  const holdsFiles = ({ defaultPrevented, dataTransfer }) =>
    !defaultPrevented && !isFromPage && dataTransfer.types.includes('Files');
  document.addEventListener('dragstart', () => {
    isFromPage = true;
  });
  document.addEventListener('dragend', () => {
    isFromPage = false;
  });
  document.addEventListener('dragover', (event) => {
    const isForPage = holdsFiles(event);
    if (isForPage) event.preventDefault();
    classList.toggle('dropping-files', isForPage && takesFiles());
  });
  document.addEventListener('dragleave', ({ relatedTarget }) => {
    if (!relatedTarget) classList.remove('dropping-files');
  });
  document.addEventListener('drop', (event) => {
    classList.remove('dropping-files');
    if (!holdsFiles(event)) return;
    event.preventDefault();
    if (takesFiles()) onFiles([...event.dataTransfer.files]);
  });
}
