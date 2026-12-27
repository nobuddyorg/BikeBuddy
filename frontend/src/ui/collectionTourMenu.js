// The menu of a ride or a planned route in a collection, at its row or at its line on the map.
import * as i18n from './i18n.js';
import { setVisible } from './dom.js';
import * as dom from './collectionDom.js';
import { createRowMenu } from './rowMenu.js';

const menu = createRowMenu({
  menu: dom.collectionTourMenu,
  elsewhere: () => dom.collectionTitle,
});

export const isItemMenuOpen = (itemId) => menu.about() === itemId;

export const closeItemMenu = menu.close;

/** Which moves are possible; the pressed one gives the focus on where it is not any more. */
export function renderPlace({ index, count }) {
  const [earlier, later] = [dom.moveCollectionTourEarlierButton, dom.moveCollectionTourLaterButton];
  const { activeElement } = document;
  const [isFirst, isLast] = [index === 0, index === count - 1];
  setVisible(earlier, !isFirst);
  setVisible(later, !isLast);
  if (activeElement === earlier && isFirst && !isLast) later.focus();
  if (activeElement === later && isLast && !isFirst) earlier.focus();
}

/** Another device may have taken out what it is about. @param {string[]} itemIds those there are */
export function closeItemMenuWithout(itemIds) {
  if (!itemIds.includes(menu.about())) closeItemMenu();
}

/**
 * @param {{
 *   item: { id: string, name: string, plan?: object },
 *   place: { index: number, count: number },
 *   canShare: boolean,
 *   anchor: { top: number, left: number, right: number, bottom: number },
 *   opener: () => HTMLElement | null,
 * }} choice `anchor` and `opener` as in rowMenu.js
 */
export function openItemMenu({ item, place, canShare, anchor, opener }) {
  const isPlanned = item.plan !== undefined;
  setVisible(dom.rideCollectionPlanButton, isPlanned);
  // Texts and photos belong to what was ridden.
  setVisible(dom.writeCollectionTourButton, !isPlanned);
  setVisible(dom.shareCollectionTourButton, canShare);
  renderPlace(place);
  menu.open({
    about: item.id,
    label: i18n.t('collection.tourMenuAria', { name: item.name }),
    anchor,
    opener,
  });
}

/** @param {{ [name: string]: (itemId: string) => void }} actions after a move the menu stays open */
export function setupItemMenu(actions) {
  const closing = (action) => () => {
    const itemId = menu.about();
    closeItemMenu();
    action(itemId);
  };
  const { onOpen, onRidden, onWrite, onShare, onEarlier, onLater, onRemove } = actions;
  dom.openCollectionTourButton.addEventListener('click', closing(onOpen));
  dom.rideCollectionPlanButton.addEventListener('click', closing(onRidden));
  dom.writeCollectionTourButton.addEventListener('click', closing(onWrite));
  dom.shareCollectionTourButton.addEventListener('click', closing(onShare));
  dom.removeCollectionTourButton.addEventListener('click', closing(onRemove));
  dom.moveCollectionTourEarlierButton.addEventListener('click', () => onEarlier(menu.about()));
  dom.moveCollectionTourLaterButton.addEventListener('click', () => onLater(menu.about()));
}
