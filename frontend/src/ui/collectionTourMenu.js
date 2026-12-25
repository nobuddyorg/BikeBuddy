// The menu of a ride in a collection, at its row or at its line on the map.
import * as i18n from './i18n.js';
import * as dom from './collectionDom.js';
import { createRowMenu } from './rowMenu.js';

const menu = createRowMenu({
  menu: dom.collectionTourMenu,
  elsewhere: () => dom.collectionTitle,
});

export const isTourMenuOpen = (tourId) => menu.about() === tourId;

export const closeTourMenu = menu.close;

/** Which moves are possible; the pressed one gives the focus on where it is not any more. */
export function renderTourMenu({ index, count }) {
  const [earlier, later] = [dom.moveCollectionTourEarlierButton, dom.moveCollectionTourLaterButton];
  const { activeElement } = document;
  earlier.disabled = index === 0;
  later.disabled = index === count - 1;
  if (activeElement === earlier && earlier.disabled) (later.disabled ? null : later)?.focus();
  if (activeElement === later && later.disabled) (earlier.disabled ? null : earlier)?.focus();
}

/** Another device may have taken out the ride it is about. @param {string[]} tourIds those there are */
export function closeTourMenuWithout(tourIds) {
  if (!tourIds.includes(menu.about())) closeTourMenu();
}

/**
 * @param {{
 *   tour: { id: string, name: string },
 *   place: { index: number, count: number },
 *   anchor: { top: number, right: number, bottom: number },
 *   opener: () => HTMLElement | null,
 * }} choice `anchor` and `opener` as in rowMenu.js
 */
export function openTourMenu({ tour, place, anchor, opener }) {
  renderTourMenu(place);
  menu.open({
    about: tour.id,
    label: i18n.t('collection.tourMenuAria', { name: tour.name }),
    anchor,
    opener,
  });
}

/** @param {{ [name: string]: (tourId: string) => void }} actions; after a move the menu stays open */
export function setupTourMenu({ onOpen, onWrite, onShare, onEarlier, onLater, onRemove }) {
  const closing = (action) => () => {
    const tourId = menu.about();
    closeTourMenu();
    action(tourId);
  };
  dom.openCollectionTourButton.addEventListener('click', closing(onOpen));
  dom.writeCollectionTourButton.addEventListener('click', closing(onWrite));
  dom.shareCollectionTourButton.addEventListener('click', closing(onShare));
  dom.removeCollectionTourButton.addEventListener('click', closing(onRemove));
  dom.moveCollectionTourEarlierButton.addEventListener('click', () => onEarlier(menu.about()));
  dom.moveCollectionTourLaterButton.addEventListener('click', () => onLater(menu.about()));
}
