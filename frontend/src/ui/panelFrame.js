// The frame of an open collection or trip: in the place of the list, with one Back step and an address.
import { state } from './state.js';
import { announce, COLLECTIONS_CHANGED, TOURS_CHANGED, whenAnnounced } from './events.js';
import { hideElement, showElement } from './dom.js';
import { isMapShown, isMobileLayout, refreshMapSize } from './map.js';
import { redrawSelectedToursInPlace } from './routes.js';
import { openLayers, pushLayer, releaseLayer, syncUrl, whenHistorySettled } from './router.js';

/**
 * @typedef {{
 *   panel: HTMLElement, title: HTMLElement, onLeave: (id: string) => void, focusRow: (id: string) => void,
 * }} Frame `onLeave` clears panel and map, also when the session ends; `focusRow` gives the focus back
 *   to the row it was opened from
 */

const NOTHING = { frame: undefined, id: '' };

// One panel is open at a time, a collection's or a trip's, and one Back step leaves it.
/** @type {{ frame?: Frame, id: string }} */
let shown = NOTHING;
let listScrolledTo = 0;

function leave() {
  const { frame, id } = shown;
  shown = NOTHING;
  frame?.onLeave(id);
  if (frame) hideElement(frame.panel);
}

function close() {
  const { frame, id } = shown;
  // Back after the end of the session.
  if (!frame) return;
  const { activeElement } = document;
  const hadFocus = activeElement === document.body || frame.panel.contains(activeElement);
  leave();
  releaseLayer(close);
  // What was tapped in the panel and still loads would open over the list.
  state.awaitedScreen = { name: '' };
  state.openCollectionId = '';
  state.openDayId = '';
  state.todayOpen = false;
  syncUrl();
  announce(TOURS_CHANGED);
  refreshMapSize();
  if (isMobileLayout()) window.scrollTo(0, listScrolledTo);
  if (isMapShown()) redrawSelectedToursInPlace();
  if (hadFocus) frame.focusRow(id);
}

// The page is shorter while a tour is open, so Back would restore a wrong place after the focus on
// the row has found the right one.
async function keepBrowserFromScrolling() {
  await whenHistorySettled();
  if (shown.frame) history.scrollRestoration = 'manual';
}

function show(frame, id) {
  if (!shown.frame) listScrolledTo = window.scrollY;
  else if (shown.frame !== frame) leave();
  state.openCollectionId = id;
  shown = { frame, id };
  showElement(frame.panel);
  announce(TOURS_CHANGED);
  if (openLayers().includes(close)) syncUrl();
  else pushLayer(close);
  keepBrowserFromScrolling();
  frame.title.focus({ preventScroll: true });
  if (isMobileLayout()) window.scrollTo(0, 0);
  frame.panel.scrollTop = 0;
  refreshMapSize();
}

// The session has ended; its address stays, so that signing in again opens it.
whenAnnounced(COLLECTIONS_CHANGED, () => {
  if (!state.openCollectionId) leave();
});

/**
 * @param {Frame} frame
 * @returns {{ shownId: () => string, show: (id: string) => void, close: () => void }} `shownId` is ''
 *   while another panel or the list is shown; `show` opens it for the panel to fill
 */
export const createPanelFrame = (frame) => ({
  shownId: () => (shown.frame === frame ? shown.id : ''),
  show: (id) => show(frame, id),
  close,
});
