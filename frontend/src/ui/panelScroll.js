import { isMobileLayout, map } from './map.js';

/**
 * What scrolls the rows of a panel, for createRowDrag: on a phone the page, below its sticky map, else the
 * panel.
 *
 * @param {HTMLElement} panel
 */
export function panelScrollArea(panel) {
  if (isMobileLayout()) {
    const { bottom } = map.getContainer().getBoundingClientRect();
    return {
      scroller: document.scrollingElement,
      top: Math.max(bottom, 0),
      bottom: window.innerHeight,
    };
  }
  const { top, bottom } = panel.getBoundingClientRect();
  return { scroller: panel, top, bottom };
}
