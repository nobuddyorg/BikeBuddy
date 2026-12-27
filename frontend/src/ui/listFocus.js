// Focus targets in the sidebar's lists, for the moments a re-render or a closing panel would drop focus.
import { firstPlanButton, mainNav, sidebarTabs, sidebarUploadButton } from './dom.js';

const isRendered = (element) => element.offsetParent !== null;
const rowContents = (list) => [...list.querySelectorAll('.tour-item-content')];

// Where the focus goes when its row is not in sight: behind the planned tab, filtered out, or in another place.
const elsewhere = () =>
  [
    sidebarTabs.querySelector('[aria-selected="true"]'),
    mainNav.querySelector('[aria-current="page"]'),
  ].find(isRendered);

export function focusTourRow(tourId) {
  const id = CSS.escape(tourId);
  // In its list, or among what a search has found, which takes the place of the lists.
  const rows = document.querySelectorAll(
    `#tour-item-${id} .tour-item-content, .search-row[data-hit-id="${id}"]`,
  );
  ([...rows].find(isRendered) ?? elsewhere())?.focus();
}

/** Of the tours or plans in a list, in the order shown. */
export const shownIds = (list) =>
  rowContents(list).map(({ parentElement }) => parentElement.id.slice('tour-item-'.length));

/** Where the first of these tours or plans sits in its rendered list, or -1. */
export function rowIndex(list, ids) {
  return shownIds(list).findIndex((id) => ids.includes(id));
}

// The row that took that place, else the last row, else what the empty list offers, else the tab in
// front of them. Not the search: a delete would leave Ctrl+Z to its text.
export function focusRowAt(list, index) {
  const rows = rowContents(list);
  const candidates = [
    ...[rows[index], rows.at(-1)],
    ...[sidebarUploadButton, firstPlanButton, elsewhere()],
  ];
  candidates.find((candidate) => candidate && isRendered(candidate))?.focus();
}
