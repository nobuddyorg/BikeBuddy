import * as dom from './dom.js';
import { isMobileLayout, map } from './map.js';

// The phone scrolls the page, below its sticky map; the desktop scrolls the panel. Both end at the
// line with the route's figures, which is sticky too.
export function scrollArea() {
  const outcomeTop = dom.plannerOutcome.getBoundingClientRect().top;
  if (isMobileLayout()) {
    const { bottom } = map.getContainer().getBoundingClientRect();
    return {
      scroller: document.scrollingElement,
      top: Math.max(bottom, 0),
      bottom: Math.min(window.innerHeight, outcomeTop),
    };
  }
  const { top, bottom } = dom.plannerPanel.getBoundingClientRect();
  return { scroller: dom.plannerPanel, top, bottom: Math.min(bottom, outcomeTop) };
}

const rowAt = (index) => dom.plannerStops.children[index];

/**
 * Runs a change that puts the selection's bar above the list, on a phone, or takes it away: the stop
 * stays under the finger as far as it can, and never under the bar.
 */
export function holdingStop({ index, change }) {
  const before = rowAt(index).getBoundingClientRect().top;
  change();
  scrollArea().scroller.scrollBy(0, rowAt(index).getBoundingClientRect().top - before);
  bringStopIntoView(index);
}

export function bringStopIntoView(index) {
  const row = rowAt(index);
  // With the stop before it, which says where on the way this one is.
  const before = rowAt(index - 1)?.offsetHeight ?? 0;
  row.style.scrollMarginTop = `${dom.plannerFind.offsetHeight + before}px`;
  row.scrollIntoView({ block: 'nearest' });
}
