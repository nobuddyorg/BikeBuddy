// A menu that serves many rows or places on the map, and opens where it was asked for.
import { hideElement, isHidden, showElement } from './dom.js';
import { createMenuSheet } from './menuSheet.js';
import { placeMenu } from './placeMenu.js';

/**
 * @template T
 * @typedef {{
 *   about: T, label: string, anchor: { top: number, left: number, right: number, bottom: number },
 *   opener: () => HTMLElement | null | undefined,
 * }} Opening `anchor` in the window; `opener` answers what gets the focus back, as a change draws the
 *   rows anew
 */

/**
 * @template T
 * @param {{ menu: HTMLElement, elsewhere: () => HTMLElement }} options `elsewhere` takes the focus where
 *   no opener is left
 * @returns {{ about: () => T | undefined, open: (opening: Opening<T>) => void, close: () => void }}
 *   `about` is what it is open for
 */
export function createRowMenu({ menu, elsewhere }) {
  /** @type {Opening<T> | undefined} */
  let opening;
  const sheet = createMenuSheet({ menu, close });

  function close() {
    if (!opening) return;
    const hadFocus = menu.contains(document.activeElement);
    hideElement(menu);
    sheet.leave();
    const opener = opening.opener();
    opening = undefined;
    opener?.setAttribute('aria-expanded', 'false');
    if (hadFocus) (opener ?? elsewhere()).focus();
  }

  document.addEventListener('pointerdown', ({ target }) => {
    // The button that opened it closes it itself, or its click would open it again.
    if (!opening || opening.opener()?.contains(/** @type {Node} */ (target))) return;
    if (!menu.contains(/** @type {Node} */ (target))) close();
  });
  // Not on scroll: rows drawn anew scroll too, and what moves a row leaves its menu open.
  document.addEventListener(
    'wheel',
    ({ target }) => {
      if (!menu.contains(/** @type {Node} */ (target))) close();
    },
    { capture: true, passive: true },
  );
  menu.addEventListener('focusout', ({ relatedTarget }) => {
    if (relatedTarget && !menu.contains(/** @type {Node} */ (relatedTarget))) close();
  });
  // Capture phase, as in popover.js: a dialog or the planner must not use the same Escape.
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || !opening) return;
      event.preventDefault();
      close();
    },
    { capture: true },
  );

  return {
    about: () => opening?.about,
    open(next) {
      close();
      opening = next;
      menu.setAttribute('aria-label', next.label);
      showElement(menu);
      next.opener()?.setAttribute('aria-expanded', 'true');
      placeMenu({ menu, anchor: next.anchor });
      sheet.enter();
      const items = [...menu.querySelectorAll('button')];
      items.find((item) => !isHidden(item) && !item.disabled)?.focus({ preventScroll: true });
    },
    close,
  };
}
