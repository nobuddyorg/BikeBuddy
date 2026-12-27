// Where the rider is: asked of the phone only after a tap, shown on this page and nowhere else. It is
// never sent or stored, and forgotten once Today is left.
import { coordinatesText } from '../lib/navigationLinks.js';
import * as i18n from './i18n.js';
import { map, whenCameraFree } from './map.js';

const t = i18n.t;
const L = window.L;

const ANSWER_LIMIT_MS = 20_000;
/** What the phone found this short a time ago is as good as a new answer. */
const FRESH_MS = 60_000;
/** GeolocationPositionError.PERMISSION_DENIED */
const REFUSED = 1;
/** Over the lines and the signs on them: a rider on the way is on one of them. */
const PANE = 'rider';
const PANE_Z_INDEX = 620;
const DOT = { radius: 9, weight: 3, color: '#fff', fillColor: '#1d4ed8', fillOpacity: 1 };
const AROUND = { stroke: false, fillColor: '#1d4ed8', fillOpacity: 0.15 };

/** @typedef {{ lat: number, lon: number, accuracy: number, atMs: number }} Found `accuracy` in metres */

/** @type {Found | undefined} */
let found;
/** Counts how often Today was left: an answer to a question from before comes too late. */
let timesLeft = 0;
const mark = L.layerGroup();

function createPane() {
  const pane = map.createPane(PANE);
  Object.assign(pane.style, { zIndex: PANE_Z_INDEX, pointerEvents: 'none' });
}

/** What the phone found within the last minute, without asking. */
export const freshPosition = () =>
  found && Date.now() - found.atMs < FRESH_MS ? found : undefined;

function showOnMap({ lat, lon, accuracy }) {
  if (!map.getPane(PANE)) createPane();
  const shared = { pane: PANE, interactive: false };
  mark.clearLayers();
  L.circle([lat, lon], { ...shared, ...AROUND, radius: accuracy }).addTo(mark);
  L.circleMarker([lat, lon], { ...shared, ...DOT }).addTo(mark);
  mark.addTo(map);
  if (!map.getBounds().contains([lat, lon])) {
    whenCameraFree((moveOptions) => map.panTo([lat, lon], moveOptions));
  }
}

/** What the phone answers, once the rider lets it. @returns {Promise<GeolocationPosition>} */
export const askPhone = () =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) throw new Error('This browser knows no position');
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: ANSWER_LIMIT_MS,
    });
  });

/** @returns {Promise<{ position?: Found, problem: string }>} `problem` is ready to show */
export async function findPosition() {
  const askedAfter = timesLeft;
  try {
    const { coords } = await askPhone();
    if (askedAfter !== timesLeft) return { problem: '' };
    const { latitude: lat, longitude: lon, accuracy } = coords;
    found = { lat, lon, accuracy, atMs: Date.now() };
    showOnMap(found);
    return { position: found, problem: '' };
  } catch (error) {
    const isRefused = error.code === REFUSED;
    return { problem: t(isRefused ? 'position.refused' : 'position.unavailable') };
  }
}

/** Large digits, as they are read out on the phone. @param {Found} position */
export const digitsOf = (position) => coordinatesText(position).replace(',', ', ');

/** @param {Found} position */
export const accuracyText = ({ accuracy }) =>
  t('position.accuracy', {
    metres: new Intl.NumberFormat(i18n.intlLocale()).format(Math.round(accuracy)),
  });

export function forgetPosition() {
  timesLeft += 1;
  found = undefined;
  mark.clearLayers();
  mark.remove();
}
