import { t } from './i18n.js';
import { wirePanelMenu } from './panelMenu.js';

/**
 * A sort button with its menu; the choice that holds is marked each time it opens.
 *
 * @param {{
 *   container: HTMLElement, trigger: HTMLElement, menu: HTMLElement,
 *   options: { key: string, labelKey?: string, name?: string }[], chosen: () => string, onChoose: (key: string) => void,
 * }} parts
 */
export function wireSortMenu({ container, trigger, menu, options, chosen, onChoose }) {
  const buttons = options.map(({ key, labelKey, name }) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'sort-menu-option';
    option.dataset.value = key;
    if (labelKey) option.dataset.i18n = labelKey;
    // A language is called the same in all of them.
    option.textContent = name ?? t(labelKey);
    const item = document.createElement('li');
    item.append(option);
    menu.append(item);
    return option;
  });
  wirePanelMenu({
    trigger,
    menu,
    container,
    actions: buttons.map((option) => [option, () => onChoose(option.dataset.value)]),
    onOpen() {
      for (const option of buttons) {
        option.setAttribute('aria-current', String(option.dataset.value === chosen()));
      }
    },
  });
}
