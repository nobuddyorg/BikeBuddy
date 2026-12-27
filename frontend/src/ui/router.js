import { state } from './state.js';
import { parseAppUrl, buildAppUrl } from '../lib/url.js';

// One entry per pushState, so popstate knows how many layers to close to reach its depth.
/** @type {{ close: () => void, staysOnPage: boolean }[]} */
const layerStack = [];
const indexOfLayer = (close) => layerStack.findLastIndex((layer) => layer.close === close);
const layerListeners = [];
const NO_DEEP_LINK = { tourId: '', collectionId: '', dayId: '', view: '' };
let deepLink = NO_DEEP_LINK;
let adminPageAsked = false;
let accountLeftAt = '';
// A step back of our own lands only later: its popstate must close nothing, and an entry
// pushed before that would be skipped.
let ownBackPending = false;

/** @param {() => void} listener hears whenever something has opened or closed on top of the page */
export const whenLayersChange = (listener) => layerListeners.push(listener);
const reportLayers = () => layerListeners.forEach((listener) => listener());

function currentUrl() {
  return buildAppUrl(
    {
      sort: state.sort,
      search: state.search,
      inView: state.filterInView,
      tourId: state.selectedTourId,
      collectionId: state.openCollectionId,
      dayId: state.openDayId,
      view: state.tripView,
      adminPage: state.adminPage,
      place: state.place,
    },
    location.pathname,
  );
}

const entryDepth = () => history.state?.depth ?? 0;

// One entry per open layer. While our own step back is pending, its popstate catches up instead.
function matchEntriesToLayers() {
  if (ownBackPending) return;
  if (entryDepth() > layerStack.length) {
    ownBackPending = true;
    history.go(layerStack.length - entryDepth());
    return;
  }
  for (let depth = entryDepth() + 1; depth <= layerStack.length; depth++) {
    history.pushState({ depth }, '', currentUrl());
  }
}

// What the URL links to opens only once the tours have loaded (consumeDeepLink).
export function readInitialUrl() {
  // A reload keeps the entry's depth but not the layers, so the depth starts over.
  accountLeftAt = history.state?.accountLeftAt ?? '';
  if (entryDepth()) history.replaceState({ depth: 0 }, '');
  const parsed = parseAppUrl(location.search, location.hash);
  if (parsed.sort) state.sort = parsed.sort;
  if (parsed.search) state.search = parsed.search;
  if (parsed.inView) state.filterInView = true;
  state.place = parsed.place;
  const { tourId, collectionId, dayId, view } = parsed;
  deepLink = { tourId, collectionId, dayId, view };
  adminPageAsked = parsed.adminPage;
}

/** The tour, or the collection or trip with its day or view, to open: only the first time. */
export function consumeDeepLink() {
  const link = deepLink;
  deepLink = NO_DEEP_LINK;
  return link;
}

/** Whether the page was loaded on the admin page's address; asked once. */
export function consumeAdminLink() {
  const asked = adminPageAsked;
  adminPageAsked = false;
  return asked;
}

/** A link leads out of the account, or a reload does: the page opens it again. @param {string} controlId what was pressed */
export function leaveAccount(controlId) {
  history.replaceState({ ...history.state, accountLeftAt: controlId }, '');
}

/** The id of what it was left by, '' unless it was; asked once. */
export function consumeAccountLeftAt() {
  const controlId = accountLeftAt;
  accountLeftAt = '';
  return controlId;
}

// Filter and selection changes replace the entry; only opening a layer adds one.
export function syncUrl() {
  history.replaceState(history.state, '', currentUrl());
}

// Back pops the entry and runs `close` once; the open path must never call it itself. `below` is
// how many open layers stay on top of it; one that `staysOnPage` leaves the page behind it in use.
export function pushLayer(close, { below = 0, staysOnPage = false } = {}) {
  layerStack.splice(layerStack.length - below, 0, { close, staysOnPage });
  reportLayers();
  matchEntriesToLayers();
}

// A close by button or Escape takes its entry back too, so Back never lands on a closed layer.
export function releaseLayer(close) {
  const index = indexOfLayer(close);
  if (index === -1) return;
  // An entry carries only its depth, so one is as good as another for a layer below the top.
  layerStack.splice(index, 1);
  reportLayers();
  matchEntriesToLayers();
}

// Each runs its own `close`, from the top one down, and is told of by the time it does.
function closeDownTo(depth) {
  while (layerStack.length > depth) {
    const { close } = layerStack.pop();
    reportLayers();
    close();
    // Again, as only now a dialog no longer counts as open.
    reportLayers();
  }
}

/** Closes everything that is open, as Back would, down to the layer to `keep`. @param {{ keep?: () => void }} choice */
export function closeLayers({ keep }) {
  closeDownTo(indexOfLayer(keep) + 1);
  matchEntriesToLayers();
}

/** Resolves once no step back is on its way: one landing later cancels a navigation begun before it. */
export async function whenHistorySettled() {
  while (ownBackPending) {
    await new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }));
  }
}

/** The open layers, bottom first. */
export const openLayers = () => layerStack.map(({ close }) => close);

/** Those that take the page's place: no menu and no selection. */
export const layersOverPage = () =>
  layerStack.filter(({ staysOnPage }) => !staysOnPage).map(({ close }) => close);

// The entry Back lands on still shows the URL from before the layer closed, or the filters changed
// under it. Signed out it stays, so that signing in again opens the same tour.
function syncUrlAfterBack() {
  if (state.user) syncUrl();
}

export function initHistory() {
  window.addEventListener('popstate', () => {
    if (ownBackPending) {
      ownBackPending = false;
      syncUrlAfterBack();
      matchEntriesToLayers();
      return;
    }
    const depth = entryDepth();
    // Forward reopens nothing, and staying on a closed layer's entry would cost the next Back.
    if (depth > layerStack.length) {
      matchEntriesToLayers();
      return;
    }
    // Also fires for an address changed by hand or by the sign-in, which must stay as it is.
    if (layerStack.length === depth) return;
    closeDownTo(depth);
    syncUrlAfterBack();
  });
}
