// The menu of a ride in a collection, at its row or at its line on the map.
import { menuPlace } from '../lib/layout.js';
import * as i18n from './i18n.js';
import { hideElement, isHidden, showElement } from './dom.js';
import * as dom from './collectionDom.js';

const MARGIN_PX = 8;
const OFFSET_PX = 4;

let open = { tourId: '', opener: undefined };

const isOpen = () => !isHidden(dom.collectionTourMenu);
export const isTourMenuOpen = (tourId) => isOpen() && open.tourId === tourId;

/** Which moves are possible; the pressed one gives the focus on where it is not any more. */
export function renderTourMenu({ index, count }) {
  const [earlier, later] = [dom.moveCollectionTourEarlierButton, dom.moveCollectionTourLaterButton];
  const { activeElement } = document;
  earlier.disabled = index === 0;
  later.disabled = index === count - 1;
  if (activeElement === earlier && earlier.disabled) (later.disabled ? null : later)?.focus();
  if (activeElement === later && later.disabled) (earlier.disabled ? null : earlier)?.focus();
}

export function closeTourMenu() {
  if (!isOpen()) return;
  const hadFocus = dom.collectionTourMenu.contains(document.activeElement);
  hideElement(dom.collectionTourMenu);
  const opener = open.opener();
  opener?.setAttribute('aria-expanded', 'false');
  if (hadFocus) opener?.focus();
  open = { tourId: '', opener: undefined };
}

/**
 * @param {{
 *   tour: { id: string, name: string },
 *   place: { index: number, count: number },
 *   anchor: { top: number, right: number, bottom: number },
 *   opener: () => HTMLElement | null,
 * }} choice `anchor` in the window; `opener` answers what gets the focus back, as a move draws the rows
 *   anew
 */
export function openTourMenu({ tour, place, anchor, opener }) {
  closeTourMenu();
  open = { tourId: tour.id, opener };
  const menu = dom.collectionTourMenu;
  menu.setAttribute('aria-label', i18n.t('collection.tourMenuAria', { name: tour.name }));
  showElement(menu);
  renderTourMenu(place);
  opener()?.setAttribute('aria-expanded', 'true');
  const { top, left } = menuPlace({
    anchor,
    menu: { width: menu.offsetWidth, height: menu.offsetHeight },
    viewport: { width: document.documentElement.clientWidth, height: window.innerHeight },
    offset: OFFSET_PX,
    margin: MARGIN_PX,
  });
  menu.style.top = `${top}px`;
  menu.style.left = `${left}px`;
  dom.openCollectionTourButton.focus({ preventScroll: true });
}

/** @param {{ [name: string]: (tourId: string) => void }} actions; after a move the menu stays open */
export function setupTourMenu({ onOpen, onWrite, onShare, onEarlier, onLater, onRemove }) {
  const closing = (action) => () => {
    const { tourId } = open;
    closeTourMenu();
    action(tourId);
  };
  dom.openCollectionTourButton.addEventListener('click', closing(onOpen));
  dom.writeCollectionTourButton.addEventListener('click', closing(onWrite));
  dom.shareCollectionTourButton.addEventListener('click', closing(onShare));
  dom.removeCollectionTourButton.addEventListener('click', closing(onRemove));
  dom.moveCollectionTourEarlierButton.addEventListener('click', () => onEarlier(open.tourId));
  dom.moveCollectionTourLaterButton.addEventListener('click', () => onLater(open.tourId));

  document.addEventListener('pointerdown', ({ target }) => {
    // The button that opened it closes it itself, or its click would open it again.
    if (!isOpen() || open.opener()?.contains(target)) return;
    if (!dom.collectionTourMenu.contains(target)) closeTourMenu();
  });
  dom.collectionTourMenu.addEventListener('focusout', ({ relatedTarget }) => {
    if (relatedTarget && !dom.collectionTourMenu.contains(relatedTarget)) closeTourMenu();
  });
  // Capture phase, as in popover.js: a dialog or the planner must not use the same Escape.
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || !isOpen()) return;
      event.preventDefault();
      closeTourMenu();
    },
    { capture: true },
  );
}
