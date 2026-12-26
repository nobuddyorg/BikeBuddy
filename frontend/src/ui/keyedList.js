// Lists that are drawn anew while a finger, the focus or a drag is on them.
import * as i18n from './i18n.js';

/** @type {WeakMap<Element, { key: string, look: string }>} */
const drawn = new WeakMap();

/**
 * Shows these items and nothing else; an element whose `look` is the same as before stays as it is.
 *
 * @param {Element} container
 * @param {{ key: string, look?: unknown, create: () => Element, update?: (element: Element) => void }[]} items
 *   `look` is all that `create` draws from; `update` sees to the rest each time, such as what is typed into
 */
export function showItems(container, items) {
  const known = new Map(
    [...container.children].map((element) => [drawn.get(element)?.key, element]),
  );
  const elements = items.map(({ key, look, create, update }) => {
    const looks = { key, look: JSON.stringify([i18n.getLocale(), look]) };
    const same = known.get(key);
    const element = same && drawn.get(same).look === looks.look ? same : create();
    drawn.set(element, looks);
    update?.(element);
    return element;
  });
  const shown = new Set(elements);
  for (const element of [...container.children]) if (!shown.has(element)) element.remove();
  // One by one, as an element that is put in again loses the focus and the page its scroll position.
  let next = container.firstElementChild;
  for (const element of elements) {
    if (element === next) next = next.nextElementSibling;
    else container.insertBefore(element, next);
  }
}
