// The rides of an open collection on the map.
import { routePointSets } from '../lib/routes.js';
import { state } from './state.js';
import {
  hideElement,
  mapEmptyOverlay,
  mapLoadErrorOverlay,
  mapLoadingOverlay,
  setVisible,
  showElement,
} from './dom.js';
import { hideLines, showLines } from './lineSelection.js';
import { renderPins } from './pins.js';
import { ALL_TOURS_PADDING_PX, fitToPoints, loadMapData } from './routes.js';

let drawn = '';
// Fitted once for each opening: whatever comes later must not take the map from the rider.
let isFitted = false;

// The points are the map's own; the collection answers its tours without them.
const partsOf = (tourId) => routePointSets(state.tours.filter(({ id }) => id === tourId));
const pointSetsOf = (rides) => rides.flatMap(({ tour }) => partsOf(tour.id));

const isMapElsewhere = () => state.planning || Boolean(state.selectedTourId);

/** Draws them if they changed and no tour is open over them. */
export function drawRides({ rides, selected, onSelect, onMenu }) {
  if (isMapElsewhere()) return;
  const lines = rides.map(({ tour, number, colour, dashed }) => ({
    id: tour.id,
    parts: partsOf(tour.id),
    colour,
    dashed,
    number,
    label: tour.name,
  }));
  const key = JSON.stringify(
    lines.map(({ id, parts, label }) => [id, label, parts.map(({ length }) => length)]),
  );
  if (key === drawn) return;
  drawn = key;
  showLines({ lines, selected, onSelect, onMenu });
  renderPins();
}

/** Reads the points that are not there yet, and shows all rides at once the first time. */
export async function showRides(shown) {
  const { openCollectionId } = state;
  hideElement(mapEmptyOverlay);
  showElement(mapLoadingOverlay);
  const loaded = await loadMapData();
  hideElement(mapLoadingOverlay);
  if (state.openCollectionId !== openCollectionId || isMapElsewhere()) return;
  const pointSets = pointSetsOf(shown.rides);
  const isEmpty = pointSets.every((points) => points.length === 0);
  setVisible(mapLoadErrorOverlay, !loaded && isEmpty && shown.rides.length > 0);
  drawRides(shown);
  if (isFitted || isEmpty) return;
  isFitted = true;
  fitToPoints(pointSets, ALL_TOURS_PADDING_PX);
}

/** For the tours, or for one that is opened. */
export function clearRides() {
  drawn = '';
  hideLines();
}

/** The next collection is shown whole again. */
export function forgetFit() {
  isFitted = false;
}
