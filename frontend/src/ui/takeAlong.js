// "Share": what can be made of a look back. Each entry has a module of its own, which loads with the tap.
import { riddenParts } from '../lib/lookBack.js';
import * as dom from './lookBackDom.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { lazily, openOnTap } from './screens.js';

/** @typedef {import('../lib/lookBack.js').LookBack} LookBack */
/** @typedef {{ take: (lookBack: LookBack) => unknown }} Taker a module of an entry, which opens the dialog that makes it (makeDialog.js) */

/** @type {{ button: HTMLElement, load: () => Promise<Taker> }[]} */
const ENTRIES = [
  { button: dom.takeVideoButton, load: () => import('./replayVideo.js') },
  { button: dom.takeBookButton, load: () => import('./photoBook.js') },
  { button: dom.takePageButton, load: () => import('./storyFile.js') },
  { button: dom.takeZipButton, load: () => import('./takeAlongZip.js') },
];

/** @typedef {{ lookBack: LookBack, onShare?: () => void }} Shown `onShare` makes the picture */

/** @type {Shown} */
let shown;

const close = () => closeModal(dom.takeAlongModal);

/** @param {Shown} next */
export function openTakeAlong(next) {
  shown = next;
  // Of what is only planned there is nothing else to choose.
  if (riddenParts(next.lookBack).length === 0) next.onShare();
  else openModal(dom.takeAlongModal);
}

export function setup() {
  wireModalClose({
    modal: dom.takeAlongModal,
    closeButton: dom.closeTakeAlongButton,
    onClose: close,
  });
  dom.takePictureButton.addEventListener('click', () => {
    close();
    shown.onShare();
  });
  for (const { button, load } of ENTRIES) {
    const loadOnce = lazily(load);
    button.addEventListener('click', () => {
      // First, as nothing opens over a dialog.
      close();
      openOnTap({ name: 'taker', load: loadOnce, open: ({ take }) => take(shown.lookBack) });
    });
  }
}
