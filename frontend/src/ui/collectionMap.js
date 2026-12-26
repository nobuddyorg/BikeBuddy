// The rides and planned routes of an open collection on the map.
import { formatDistance } from '../lib/format.js';
import { routePointSets } from '../lib/routes.js';
import * as i18n from './i18n.js';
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
import { ALL_TOURS_PADDING_PX, fitToPoints, loadMapData, openCardId } from './routes.js';

let drawn = '';
// Fitted once for each opening: whatever comes later must not take the map from the rider.
let isFitted = false;

// The points are the map's own; the collection answers its tours without them.
const partsOf = ({ id, plan }) =>
  routePointSets(
    plan ? [{ heatmapData: plan.outline ?? [] }] : state.tours.filter((tour) => tour.id === id),
  );

const isMapElsewhere = () => state.planning || openCardId() !== '';

/** For the chooser, which finds a ride's own among the tours. */
const metaOf = ({ distanceKm }) =>
  [distanceKm && formatDistance(distanceKm, i18n.intlLocale()), i18n.t('collection.rowPlanned')]
    .filter(Boolean)
    .join(' · ');

/** Draws them if they changed and nothing is open over them. */
export function drawItems({ items, selected, onSelect, onMenu }) {
  if (isMapElsewhere()) return;
  const lines = items.map((item) => ({
    id: item.id,
    parts: partsOf(item),
    colour: item.colour,
    dashed: item.dashed,
    number: item.number,
    label: item.name,
    ...(item.plan && { isPlanned: true, meta: metaOf(item.plan) }),
  }));
  // A ride has the line it has; that of a plan is another once it was changed, however many points it has.
  const key = JSON.stringify(
    lines.map(({ id, parts, label, meta, isPlanned }) => [
      ...[id, label, meta],
      isPlanned ? parts : parts.map(({ length }) => length),
    ]),
  );
  if (key === drawn) return;
  drawn = key;
  showLines({ lines, selected, onSelect, onMenu });
  renderPins();
}

/** Reads the points that are not there yet, and shows everything at once the first time. */
export async function showItems(shown) {
  const { openCollectionId } = state;
  hideElement(mapEmptyOverlay);
  showElement(mapLoadingOverlay);
  const loaded = await loadMapData();
  hideElement(mapLoadingOverlay);
  if (state.openCollectionId !== openCollectionId || isMapElsewhere()) return;
  const pointSets = shown.items.flatMap(partsOf);
  const isEmpty = pointSets.every((points) => points.length === 0);
  setVisible(mapLoadErrorOverlay, !loaded && isEmpty && shown.items.length > 0);
  drawItems(shown);
  if (isFitted || isEmpty) return;
  isFitted = true;
  fitToPoints(pointSets, ALL_TOURS_PADDING_PX);
}

/** For the tours, or for what is opened. */
export function clearItems() {
  drawn = '';
  hideLines();
}

/** The next collection is shown whole again. */
export function forgetFit() {
  isFitted = false;
}
