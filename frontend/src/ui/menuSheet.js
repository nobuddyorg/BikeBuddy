// On a phone a menu is a sheet at the lower edge (.sort-menu-list in responsive.css), which Back closes too.
import * as i18n from './i18n.js';
import { createIcon } from './dom.js';
import { isMobileLayout } from './map.js';
import { pushLayer, releaseLayer } from './router.js';

/** The `close` of each. */
const sheets = new WeakSet();

/** What is behind it stays in sight. @param {() => void} layer of router.js */
export const isMenuSheet = (layer) => sheets.has(layer);

function createCloseButton(close) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-ghost icon-btn menu-sheet-close';
  button.dataset.testid = 'menu-sheet-close';
  button.dataset.i18nAriaLabel = 'common.close';
  button.setAttribute('aria-label', i18n.t('common.close'));
  button.append(createIcon('close'));
  button.addEventListener('click', close);
  return button;
}

/** What lies behind it: a tap there closes the menu and does nothing else. */
function createScrim(close) {
  const scrim = document.createElement('div');
  scrim.className = 'menu-scrim';
  scrim.addEventListener('pointerdown', (event) => event.stopPropagation());
  scrim.addEventListener('click', close);
  return scrim;
}

/**
 * @param {{ menu: HTMLElement, close: () => void }} parts
 * @returns {{ enter: () => void, leave: () => void }} for each time it opens and closes
 */
export function createMenuSheet({ menu, close }) {
  const scrim = createScrim(close);
  sheets.add(close);
  // The last one, so that the menu still begins with its first entry.
  const item = document.createElement('li');
  item.append(createCloseButton(close));
  menu.append(item);
  return {
    enter() {
      if (!isMobileLayout()) return;
      document.body.classList.add('menu-sheet-open');
      menu.before(scrim);
      pushLayer(close);
    },
    leave() {
      document.body.classList.remove('menu-sheet-open');
      scrim.remove();
      releaseLayer(close);
    },
  };
}
