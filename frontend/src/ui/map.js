import { mapContainer, appLayout, detailHead, detailPanel, planCard } from './dom.js';
import { state } from './state.js';

const L = window.L;

const INITIAL_VIEW = { center: [48.5, 10.5], zoom: 6 };
// A pixel is 1.6 km there, and a new size shifts the centre by that rounding.
const RESIZING_MOVES_METRES = 10_000;

/** Beside a line that still counts as on it, for a mouse; Leaflet turns the cursor into a hand there. */
export const MOUSE_MARGIN_PX = 6;

// One canvas for every route: SVG keeps a DOM path per tour and re-projects each on every zoom.
export const map = L.map('map', {
  ...INITIAL_VIEW,
  renderer: L.canvas({ tolerance: MOUSE_MARGIN_PX }),
});

// Before the language is loaded: applyI18n then puts it on, as on the rest of the page.
for (const [button, key] of [
  ['.leaflet-control-zoom-in', 'map.zoomIn'],
  ['.leaflet-control-zoom-out', 'map.zoomOut'],
]) {
  const { dataset } = map.getContainer().querySelector(button);
  dataset.i18nTitle = key;
  dataset.i18nAriaLabel = key;
}

/** Neither a tour nor a place has been shown yet, and the rider has not gone anywhere. */
export const showsInitialView = () =>
  map.getZoom() === INITIAL_VIEW.zoom &&
  map.getCenter().distanceTo(INITIAL_VIEW.center) < RESIZING_MOVES_METRES;

// iOS Safari pinch-zooms through gesture events that ignore touch-action; keep it off the page.
const leafletContainer = map.getContainer();
leafletContainer.addEventListener('gesturestart', (event) => event.preventDefault());
leafletContainer.addEventListener('gesturechange', (event) => event.preventDefault());

// After typing, :focus-visible takes a tap on the map for the keyboard; any key ends the tap's claim.
leafletContainer.addEventListener('pointerdown', () =>
  leafletContainer.classList.add('by-pointer'),
);
document.addEventListener('keydown', () => leafletContainer.classList.remove('by-pointer'));

// data-zoom only changes once a zoom animation has ended, so a test can wait for it.
const recordZoom = () => {
  leafletContainer.dataset.zoom = String(map.getZoom());
};
recordZoom();
map.on('zoomend', recordZoom);

// Leaflet ignores a new view while a zoom animation runs: the latest one waits and then jumps
// there unanimated. data-zooming marks the animation, so a test can wait for it.
let zoomAnimating = false;
let movesAfterZoom = [];
map.on('zoomanim', () => {
  zoomAnimating = true;
  leafletContainer.dataset.zooming = '';
});
map.on('zoomend', () => {
  zoomAnimating = false;
  const moves = movesAfterZoom;
  movesAfterZoom = [];
  moves.forEach((moveCamera) => moveCamera({ animate: false }));
  delete leafletContainer.dataset.zooming;
});

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

export function whenCameraFree(moveCamera) {
  if (zoomAnimating) movesAfterZoom = [moveCamera];
  else moveCamera(reducedMotionQuery.matches ? { animate: false } : {});
}

/** Answers the way back to the view the map shows now. */
export function rememberCamera() {
  const center = map.getCenter();
  const zoom = map.getZoom();
  return () =>
    whenCameraFree(() => {
      map.invalidateSize();
      map.setView(center, zoom, { animate: false });
    });
}

// Keyless under the OSMF tile usage policy: interactive viewing only, no prefetch, attribution shown.
const tileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  maxZoom: 19,
}).addTo(map);

// OpenStreetMap has no dark tiles; a CSS filter darkens the light ones.
function applyMapTheme(theme) {
  leafletContainer.dataset.tiles = theme;
  tileLayer.getContainer()?.classList.toggle('map-tiles-dark', theme === 'dark');
}

const themeOf = (darkQuery) => (darkQuery.matches ? 'dark' : 'light');
const darkMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
applyMapTheme(themeOf(darkMediaQuery));
darkMediaQuery.addEventListener('change', (event) => applyMapTheme(themeOf(event)));

export const plainBounds = (bounds) => ({
  south: bounds.getSouth(),
  west: bounds.getWest(),
  north: bounds.getNorth(),
  east: bounds.getEast(),
});

// margin: a fraction of the view added on every side (Leaflet's LatLngBounds.pad).
export const mapBoundsPlain = (margin = 0) => plainBounds(map.getBounds().pad(margin));

// Leaflet caches the container size; any resize needs invalidateSize after the reflow.
export function refreshMapSize() {
  requestAnimationFrame(() => map.invalidateSize());
}
window.addEventListener('resize', refreshMapSize);

// 'resize' misses container-only changes (the mobile sidebar growing, a toolbar collapsing).
new ResizeObserver(refreshMapSize).observe(map.getContainer());

// Matches the stylesheets' mobile breakpoint.
const MOBILE_LAYOUT_QUERY = '(max-width: 768px)';

export function isMobileLayout() {
  return window.matchMedia(MOBILE_LAYOUT_QUERY).matches;
}

/** On a phone it is a place of its own, beside which there is no list. */
export const isMapShown = () => !isMobileLayout() || state.place === 'map';

/** What the card of an open tour or plan covers of the map's right edge, in pixels. */
export const coveredByCard = () =>
  getComputedStyle(detailPanel).position === 'absolute'
    ? detailPanel.offsetWidth + planCard.offsetWidth
    : 0;

// Only where the in-view switch is: not on the phone, and not behind the planned tab.
export function listFollowsMap() {
  return state.filterInView && !isMobileLayout() && state.sidebarTab === 'done';
}

// A turned phone can cross between the phone and the desktop layout.
export function whenLayoutChanges(callback) {
  window.matchMedia(MOBILE_LAYOUT_QUERY).addEventListener('change', callback);
}

// On mobile the one Leaflet map moves into the detail panel as the tour's preview.
export function moveMapIntoDetailPanel() {
  if (mapContainer.classList.contains('in-detail')) return;
  mapContainer.classList.add('in-detail');
  detailHead.after(mapContainer);
  refreshMapSize();
}

export function restoreMapToAppLayout() {
  if (!mapContainer.classList.contains('in-detail')) return;
  mapContainer.classList.remove('in-detail');
  appLayout.insertBefore(mapContainer, detailPanel);
  refreshMapSize();
}

/** A map dragged across the date line gives longitudes past 180, which the API refuses. */
export function positionOf(latLng) {
  const { lat, lng } = latLng.wrap();
  return { lat, lon: lng };
}
