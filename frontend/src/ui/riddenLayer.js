// The roads the rider knows, pale below the open trip, for as long as the switch in its menu is on.
import { riddenLines } from '../lib/riddenRoads.js';
import { routePointSets } from '../lib/routes.js';
import * as i18n from './i18n.js';
import { areAllToursKnown } from './knownRides.js';
import { map } from './map.js';
import { loadMapData } from './routes.js';
import { state } from './state.js';
import { toast } from './toast.js';
import * as dom from './tripDom.js';

const t = i18n.t;
const L = window.L;

/** A fifth of what the map of all tours may take: here it lies below something else. */
const MOST_POINTS = 20_000;
const STYLE = { weight: 5, opacity: 0.35, interactive: false };

let isOn = false;
let layer;

/** Lines on the canvas leave no element behind, so a test counts them there. */
function show(lines) {
  layer?.remove();
  // One path for all: where rides lie on one another they are no darker.
  layer = L.polyline(lines, { ...STYLE, color: state.lineStyle.color }).addTo(map);
  layer.bringToBack();
  map.getContainer().dataset.riddenRoads = String(lines.length);
}

function press(on) {
  isOn = on;
  dom.riddenRoadsButton.setAttribute('aria-pressed', String(on));
}

/** Also for the panel that closes. */
export function hideRiddenRoads() {
  press(false);
  layer?.remove();
  layer = undefined;
  delete map.getContainer().dataset.riddenRoads;
}

export async function toggleRiddenRoads() {
  if (isOn) {
    hideRiddenRoads();
    return;
  }
  press(true);
  const isLoaded = (await loadMapData()) && areAllToursKnown();
  // The rider has switched it off again or closed the trip meanwhile.
  if (!isOn) return;
  const lines = riddenLines(routePointSets(state.tours), { mostPoints: MOST_POINTS });
  if (lines.length > 0) {
    show(lines);
    toast(t('ridden.shown'));
    return;
  }
  hideRiddenRoads();
  if (isLoaded) toast(t('ridden.noneNear'));
  else toast(t('map.loadErrorTitle'), { type: 'error' });
}
