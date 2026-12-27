// The places of the app, which take turns in the list column: the tours, the collections, and on a phone
// the map. What opens over one of them (a tour, a collection, the planner, a dialog …) is a layer of
// router.js: it says so with pushLayer, and the phone's bar makes way for all but a dialog.
import { exitSelectMode } from './selectMode.js';
import { DEFAULT_PLACE } from '../lib/url.js';
import { state } from './state.js';
import {
  appLayout,
  collectionsPage,
  mainNav,
  newButton,
  placeButtons,
  plannerSignedOut,
  setVisible,
  toursPage,
} from './dom.js';
import { announce, PLACE_CHANGED } from './events.js';
import { isMenuSheet } from './menuSheet.js';
import { isMobileLayout, refreshMapSize, whenLayoutChanges } from './map.js';
import { openModalCount } from './modal.js';
import { closeLayers, openLayers, pushLayer, syncUrl, whenLayersChange } from './router.js';

/** Beside the rail the map needs no place of its own: there it is the tours' (a turned phone has both). */
const shownPlace = () => (state.place === 'map' && !isMobileLayout() ? DEFAULT_PLACE : state.place);

const buttonOf = (place) => placeButtons.find(({ dataset }) => dataset.place === place);

/** The button of the open place, for the focus that nothing on the page itself can take. */
export const focusPlace = () => buttonOf(shownPlace()).focus({ preventScroll: true });

/** Where the focus goes back to after what the + has opened. */
export const focusNew = () => newButton.focus({ preventScroll: true });

function renderPlaces() {
  const place = shownPlace();
  const signedIn = Boolean(state.user);
  setVisible(mainNav, signedIn);
  setVisible(plannerSignedOut, !signedIn);
  setVisible(toursPage, signedIn && place !== 'collections');
  setVisible(collectionsPage, signedIn && place === 'collections');
  appLayout.dataset.place = place;
  for (const button of placeButtons) {
    if (button.dataset.place === place) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
}

function renderCovered() {
  const ofPlace = openLayers().includes(leavePlace) ? 1 : 0;
  // A menu and a selection leave the place where it is.
  const layers = openLayers().filter((layer) => layer !== exitSelectMode && !isMenuSheet(layer));
  const isCovered = layers.length - ofPlace - openModalCount() > 0;
  document.body.classList.toggle('is-covered', isCovered);
}

function show(place) {
  if (state.place === place) return;
  state.place = place;
  renderPlaces();
  announce(PLACE_CHANGED);
  if (isMobileLayout()) window.scrollTo(0, 0);
  refreshMapSize();
}

// Back leads from any place to the tours, and from there out of the app.
export function leavePlace() {
  const { activeElement } = document;
  show(DEFAULT_PLACE);
  if (activeElement === document.body || collectionsPage.contains(activeElement)) focusPlace();
}

/**
 * Shows a place without what lies on top of it, as if Back had closed that.
 *
 * @param {'tours' | 'collections' | 'map'} place
 */
function openPlace(place) {
  const isAway = place !== DEFAULT_PLACE;
  closeLayers({ keep: isAway ? leavePlace : undefined });
  show(place);
  if (isAway && !openLayers().includes(leavePlace)) pushLayer(leavePlace);
  syncUrl();
}

/** Once it is known who is there, or that nobody is. */
export function renderNav() {
  if (!state.user) state.place = DEFAULT_PLACE;
  renderPlaces();
  // From the address: Back leads to the tours all the same.
  const isAway = state.place !== DEFAULT_PLACE;
  if (isAway && !openLayers().includes(leavePlace)) pushLayer(leavePlace);
}

/** @param {'tours' | 'collections' | 'map'} place for an address of something that belongs there */
export function startIn(place) {
  if (state.place === place) return;
  show(place);
  if (!openLayers().includes(leavePlace)) {
    pushLayer(leavePlace, { below: openLayers().length });
  }
}

export function setupPlaces() {
  for (const button of placeButtons) {
    button.addEventListener('click', () => {
      openPlace(button.dataset.place);
      button.focus({ preventScroll: true });
    });
  }
  whenLayersChange(renderCovered);
  whenLayoutChanges(renderPlaces);
}
