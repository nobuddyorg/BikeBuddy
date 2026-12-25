import * as dom from './dom.js';
import { isMobileLayout, map } from './map.js';

// The phone scrolls the page, below its sticky map; the desktop scrolls the panel.
export function scrollArea() {
  if (isMobileLayout()) {
    const { bottom } = map.getContainer().getBoundingClientRect();
    return {
      scroller: document.scrollingElement,
      top: Math.max(bottom, 0),
      bottom: window.innerHeight,
    };
  }
  const { top, bottom } = dom.plannerPanel.getBoundingClientRect();
  return { scroller: dom.plannerPanel, top, bottom };
}

const rowAt = (index) => dom.plannerStops.children[index];

/**
 * Runs a change that puts the selection's bar above the list or takes it away: the stop stays under
 * the finger as far as it can, and never under the bar.
 */
export function holdingStop({ index, change }) {
  const before = rowAt(index).getBoundingClientRect().top;
  change();
  scrollArea().scroller.scrollBy(0, rowAt(index).getBoundingClientRect().top - before);
  bringStopIntoView(index);
}

export function bringStopIntoView(index) {
  const row = rowAt(index);
  row.style.scrollMarginTop = `${dom.plannerFind.offsetHeight}px`;
  row.scrollIntoView({ block: 'nearest' });
}
