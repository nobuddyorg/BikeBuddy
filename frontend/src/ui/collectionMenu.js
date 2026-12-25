// The menu of an open collection: edit it, sort it, delete it.
import { collectionKey } from '../lib/collectionSummaries.js';
import { menuPlace } from '../lib/layout.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { confirmDialog } from './confirm.js';
import { setVisible } from './dom.js';
import * as dom from './collectionDom.js';
import { wirePopover } from './popover.js';
import { toast } from './toast.js';
import { scheduleUndoable } from './undoableAction.js';
import { editCollection } from './collectionForms.js';
import { deleteCollection } from './collectionRequests.js';
import { focusCollectionRow } from './collectionRows.js';
import { dropCollection } from './collectionSaving.js';
import { removeSummary, showSummary, summaryOf } from './collectionSummaries.js';

const t = i18n.t;

const MARGIN_PX = 8;
const OFFSET_PX = 4;

export function renderCollectionMenu({ order, tourIds }) {
  setVisible(dom.sortCollectionButton, order === 'own' && tourIds.length > 1);
}

function placeMenu() {
  const menu = dom.collectionMenuList;
  const { top, left } = menuPlace({
    anchor: dom.collectionMenuButton.getBoundingClientRect(),
    menu: { width: menu.offsetWidth, height: menu.offsetHeight },
    viewport: { width: document.documentElement.clientWidth, height: window.innerHeight },
    offset: OFFSET_PX,
    margin: MARGIN_PX,
  });
  menu.style.top = `${top}px`;
  menu.style.left = `${left}px`;
}

/** Gone for the rider at once; deleted once the Undo window ends. */
function scheduleRemoval(summary) {
  const { id, name } = summary;
  const putBack = () => {
    // Signed out meanwhile: the next person at this browser sees none of it.
    if (state.user) showSummary(summary);
  };
  scheduleUndoable({
    keys: [collectionKey(id)],
    message: t('collection.deleted'),
    commit: async () => {
      const { problem } = await deleteCollection(id);
      if (!problem) {
        dropCollection(id);
        return;
      }
      putBack();
      if (state.user) toast(t('toast.problemWith', { name, problem }), { type: 'error' });
    },
    revert: () => {
      putBack();
      focusCollectionRow(id);
    },
  });
  removeSummary(id);
}

/**
 * @param {{ view: () => object, change: (operation: object) => boolean, close: () => void }} panel
 */
export function setupCollectionMenu({ view, change, close }) {
  const { close: closeMenu } = wirePopover({
    trigger: dom.collectionMenuButton,
    panel: dom.collectionMenuList,
    container: dom.collectionMenu,
    onOpen: placeMenu,
  });
  const closing = (action) => () => {
    closeMenu();
    action();
  };

  async function askToDelete() {
    const { id, name } = view().collection;
    const confirmed = await confirmDialog({
      title: t('collection.deleteTitle'),
      message: t('collection.deleteMessage', { name }),
      confirmLabel: t('common.delete'),
    });
    // The session may have ended behind the question.
    if (!confirmed || state.openCollectionId !== id) return;
    const summary = summaryOf(id);
    close();
    scheduleRemoval(summary);
    focusCollectionRow(id);
  }

  dom.editCollectionButton.addEventListener(
    'click',
    closing(() => editCollection({ collection: view().collection, change })),
  );
  dom.sortCollectionButton.addEventListener(
    'click',
    closing(() => change({ kind: 'sortByDate' })),
  );
  dom.deleteCollectionButton.addEventListener('click', closing(askToDelete));
}
