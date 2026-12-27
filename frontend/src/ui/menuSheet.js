// On a phone a menu is a sheet at the lower edge (.sort-menu-list in responsive.css), which Back closes too.
import * as i18n from './i18n.js';
import { createIcon, createTextSpan } from './dom.js';
import { isMobileLayout, whenLayoutChanges } from './map.js';
import { pushLayer, releaseLayer } from './router.js';

/** The `close` of each. */
const sheets = new WeakSet();

const noop = () => {};
let closeOpenMenu = noop;
// A sheet of the one layout has no place, or no way out, in the other.
whenLayoutChanges(() => closeOpenMenu());

/** @param {() => void} close */
function enterLayer(close) {
  closeOpenMenu = close;
  pushLayer(close);
}

/** @param {() => void} close */
function leaveLayer(close) {
  if (closeOpenMenu === close) closeOpenMenu = noop;
  releaseLayer(close);
}

/** What is behind it stays in sight. @param {() => void} layer of router.js */
export const isMenuSheet = (layer) => sheets.has(layer);

/**
 * For what is chosen while looking at the map, and so stands beside it without covering the rest.
 *
 * @param {{ close: () => void }} parts @returns {{ enter: () => void, leave: () => void }}
 */
export function createMapSheet({ close }) {
  sheets.add(close);
  return { enter: () => enterLayer(close), leave: () => leaveLayer(close) };
}

/** @param {() => void} close */
function createHead(close) {
  const name = createTextSpan('detail-title', '');
  // The menu has its name already.
  name.setAttribute('aria-hidden', 'true');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'head-close';
  button.dataset.testid = 'menu-sheet-close';
  button.append(createIcon('close'));
  button.addEventListener('click', close);
  const head = document.createElement('li');
  head.className = 'panel-head sheet-head';
  head.dataset.testid = 'menu-sheet-head';
  head.append(button, name);
  return {
    head,
    showName(text) {
      name.textContent = text;
      button.title = i18n.t('common.close');
      button.setAttribute('aria-label', button.title);
    },
  };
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
  const { head, showName } = createHead(close);
  sheets.add(close);
  return {
    enter() {
      enterLayer(close);
      if (!isMobileLayout()) return;
      document.body.classList.add('menu-sheet-open');
      showName(menu.getAttribute('aria-label') ?? '');
      // The last one, so that the menu still begins with its first entry.
      menu.append(head);
      menu.before(scrim);
      menu.scrollTop = 0;
    },
    leave() {
      document.body.classList.remove('menu-sheet-open');
      scrim.remove();
      head.remove();
      leaveLayer(close);
    },
  };
}
