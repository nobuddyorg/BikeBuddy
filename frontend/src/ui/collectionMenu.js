// The menu of an open collection: edit it, sort it, archive it, delete it.
import * as i18n from './i18n.js';
import { hasConditions } from '../lib/collectionRule.js';
import { renderArchiveButton, toggleArchived } from './archiving.js';
import { setVisible } from './dom.js';
import * as dom from './collectionDom.js';
import { editCollection } from './collectionForms.js';
import { askToDelete } from './collectionRemoval.js';
import { focusCard } from './collectionsPage.js';
import { changeCollection, dropCollection } from './collectionSaving.js';
import { wirePanelMenu } from './panelMenu.js';
import { lazily, openOnTap } from './screens.js';

const t = i18n.t;

const loadRuleDialog = lazily(() => import('./ruleDialog.js'));
const loadHighlightPicker = lazily(() => import('./highlightPicker.js'));

/** @param {ReturnType<typeof import('./collectionSaving.js').viewOf>} view */
export function renderCollectionMenu({ collection, tours }) {
  const { order, tourIds, planIds, rule } = collection;
  setVisible(
    dom.chooseCoverButton,
    tours.some(({ images }) => images.length > 0),
  );
  dom.collectionRuleButton.textContent = t(hasConditions(rule) ? 'rule.change' : 'rule.open');
  renderArchiveButton(dom.archiveCollectionButton, collection);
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
      [
        dom.collectionRuleButton,
        () =>
          openOnTap({
            name: 'collectionRule',
            load: loadRuleDialog,
            open: ({ openRuleDialog }) => openRuleDialog({ view, change }),
          }),
      ],
      [
        dom.chooseCoverButton,
        () =>
          openOnTap({
            name: 'coverPicker',
            load: loadHighlightPicker,
            open: ({ openCoverPicker }) => openCoverPicker({ collectionId: view().collection.id }),
          }),
      ],
      [dom.sortCollectionButton, () => change({ kind: 'sortByDate' })],
      [
        dom.archiveCollectionButton,
        () => toggleArchived({ document: view().collection, change: changeCollection, close }),
      ],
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
