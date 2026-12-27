import { createMenuSheet } from './menuSheet.js';
import { placeMenu } from './placeMenu.js';
import { wirePopover } from './popover.js';

/**
 * The menu in the head of a panel: opens at its button, and closes before what was chosen begins.
 *
 * @param {{
 *   trigger: HTMLElement, menu: HTMLElement, container: HTMLElement,
 *   actions: [HTMLElement, () => unknown][],
 * }} parts `container` holds both
 */
export function wirePanelMenu({ trigger, menu, container, actions }) {
  const sheet = createMenuSheet({ menu, close: () => close() });
  const { close } = wirePopover({
    trigger,
    panel: menu,
    container,
    onOpen: () => {
      placeMenu({ menu, anchor: trigger.getBoundingClientRect() });
      sheet.enter();
    },
    onClose: sheet.leave,
  });
  for (const [button, action] of actions) {
    button.addEventListener('click', () => {
      close();
      action();
    });
  }
}
