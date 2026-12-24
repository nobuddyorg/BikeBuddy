import { state } from './state.js';
import { parseAppUrl, buildAppUrl } from '../lib/url.js';

// One entry per pushState, so popstate knows how many layers to close to reach its depth.
const layerStack = [];
let pendingTourId = '';
// Steps back of our own, whose popstate must close nothing.
let ownBacks = 0;

function currentUrl() {
  return buildAppUrl(
    {
      sort: state.sort,
      search: state.search,
      inView: state.filterInView,
      tourId: state.selectedTourId,
    },
    location.pathname,
  );
}

// The deep-linked tour opens only once the tours have loaded (consumeDeepLinkTourId).
export function readInitialUrl() {
  // A reload keeps the entry's depth but not the layers, so the depth starts over.
  if (history.state?.depth) history.replaceState({ depth: 0 }, '');
  const parsed = parseAppUrl(location.search, location.hash);
  if (parsed.sort) state.sort = parsed.sort;
  if (parsed.search) state.search = parsed.search;
  if (parsed.inView) state.filterInView = true;
  pendingTourId = parsed.tourId;
}

export function consumeDeepLinkTourId() {
  const tourId = pendingTourId;
  pendingTourId = '';
  return tourId;
}

// Filter and selection changes replace the entry; only opening a layer adds one.
export function syncUrl() {
  history.replaceState(history.state, '', currentUrl());
}

// Back pops the entry and runs `close` once; the open path must never call it itself.
export function pushLayer(close) {
  layerStack.push(close);
  history.pushState({ depth: layerStack.length }, '', currentUrl());
}

// A close by button or Escape takes its entry back too, so Back never lands on a closed layer.
export function releaseLayer(close) {
  const index = layerStack.lastIndexOf(close);
  if (index === -1) return;
  // An entry carries only its depth, so one is as good as another for a layer below the top.
  layerStack.splice(index, 1);
  ownBacks++;
  history.back();
}

/** The open layers, bottom first. */
export const openLayers = () => [...layerStack];

export function initHistory() {
  window.addEventListener('popstate', () => {
    if (ownBacks > 0) {
      ownBacks--;
      // The entry Back lands on still shows the URL from before the layer closed.
      syncUrl();
      return;
    }
    const depth = history.state?.depth ?? 0;
    // Forward reopens nothing, and staying on a closed layer's entry would cost the next Back.
    if (depth > layerStack.length) {
      ownBacks++;
      history.go(layerStack.length - depth);
      return;
    }
    // Also fires for an address changed by hand or by the sign-in, which must stay as it is.
    if (layerStack.length === depth) return;
    while (layerStack.length > depth) layerStack.pop()();
    // The filters may have changed under the layer.
    syncUrl();
  });
}
