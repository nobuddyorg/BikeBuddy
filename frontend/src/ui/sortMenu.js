import { menuPlace } from '../lib/layout.js';
import { t } from './i18n.js';
import { createMenuSheet } from './menuSheet.js';
import { wirePopover } from './popover.js';

const MENU_EDGE_MARGIN_PX = 16;
const MENU_OFFSET_PX = 6;

/**
 * A sort button with its menu; the choice that holds is marked each time it opens.
 *
 * @param {{
 *   container: HTMLElement, trigger: HTMLElement, menu: HTMLElement,
 *   options: { key: string, labelKey?: string, name?: string }[], chosen: () => string, onChoose: (key: string) => void,
 * }} parts
 */
export function wireSortMenu({ container, trigger, menu, options, chosen, onChoose }) {
  const place = () => {
    menu.querySelectorAll('.sort-menu-option').forEach((option) => {
      option.setAttribute('aria-current', String(option.dataset.value === chosen()));
    });
    // Fixed position escapes the clipping of the list column.
    const { innerWidth: width, innerHeight: height } = window;
    const { top, left } = menuPlace({
      anchor: trigger.getBoundingClientRect(),
      menu: { width: menu.offsetWidth, height: menu.offsetHeight },
      viewport: { width, height },
      offset: MENU_OFFSET_PX,
      margin: MENU_EDGE_MARGIN_PX,
    });
    menu.style.top = `${top}px`;
    menu.style.left = `${left}px`;
  };
  const sheet = createMenuSheet({ menu, close: () => close() });
  const { close } = wirePopover({
    trigger,
    panel: menu,
    container,
    onOpen: () => {
      place();
      sheet.enter();
    },
    onClose: sheet.leave,
  });
  menu.append(
    ...options.map(({ key, labelKey, name }) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'sort-menu-option';
      option.dataset.value = key;
      if (labelKey) option.dataset.i18n = labelKey;
      // A language is called the same in all of them.
      option.textContent = name ?? t(labelKey);
      option.addEventListener('click', () => {
        onChoose(key);
        close();
      });
      const item = document.createElement('li');
      item.append(option);
      return item;
    }),
  );
}
