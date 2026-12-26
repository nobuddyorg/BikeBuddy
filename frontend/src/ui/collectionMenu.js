// The menu of an open collection: edit it, sort it, delete it.
import * as i18n from './i18n.js';
import { setVisible } from './dom.js';
import * as dom from './collectionDom.js';
import { editCollection } from './collectionForms.js';
import { askToDelete } from './collectionRemoval.js';
import { focusCard } from './collectionsPage.js';
import { dropCollection } from './collectionSaving.js';
import { wirePanelMenu } from './panelMenu.js';

const t = i18n.t;

export function renderCollectionMenu({ order, tourIds, planIds }) {
  setVisible(dom.sortCollectionButton, order === 'own' && tourIds.length + planIds.length > 1);
}

/**
 * @param {{ view: () => object, change: (operation: object) => boolean, close: () => void }} panel
 */
export function setupCollectionMenu({ view, change, close }) {
  wirePanelMenu({
    trigger: dom.collectionMenuButton,
    menu: dom.collectionMenuList,
    container: dom.collectionMenu,
    actions: [
      [dom.editCollectionButton, () => editCollection({ collection: view().collection, change })],
      [dom.sortCollectionButton, () => change({ kind: 'sortByDate' })],
      [
        dom.deleteCollectionButton,
        () =>
          askToDelete({
            title: t('collection.deleteTitle'),
            message: t('collection.deleteMessage', { name: view().collection.name }),
            deleted: t('collection.deleted'),
            close,
            drop: dropCollection,
            focusRow: focusCard,
          }),
      ],
    ],
  });
}
