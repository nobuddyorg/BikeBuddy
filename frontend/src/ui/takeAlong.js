// "Take along": what can be made of a look back. Each entry has a module of its own, which loads with the tap.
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

/** @type {LookBack | undefined} */
let taken;

const close = () => closeModal(dom.takeAlongModal);

/** @param {{ lookBack: LookBack }} shown */
export function openTakeAlong({ lookBack }) {
  taken = lookBack;
  openModal(dom.takeAlongModal);
}

export function setup() {
  wireModalClose({
    modal: dom.takeAlongModal,
    closeButton: dom.closeTakeAlongButton,
    onClose: close,
  });
  for (const { button, load } of ENTRIES) {
    const loadOnce = lazily(load);
    button.addEventListener('click', () => {
      // First, as nothing opens over a dialog.
      close();
      openOnTap({ name: 'taker', load: loadOnce, open: ({ take }) => take(taken) });
    });
  }
}
