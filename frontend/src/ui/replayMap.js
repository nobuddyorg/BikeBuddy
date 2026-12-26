// What a replay draws on the map: the lines as far as they are ridden, where one is, and the pictures. It has
// a pane of its own over the lines that are there, which make room (css/replay.css) but stay as they are.
import { wayUntil } from '../lib/riddenWay.js';
import { CASING_PX, LINE_WEIGHT, strokeOf } from './lineSelection.js';
import { map, whenCameraFree } from './map.js';

const L = window.L;

const PANE = 'replay';
const PHOTO_SIZE_PX = 144;
// The height .replay-photo::after shows below the photo.
const PHOTO_POINTER_PX = 10;
const SIDE_PX = 32;
/** Room for the picture above a line, as long as the map is high enough. */
const MOST_ROOM_ABOVE_PX = PHOTO_SIZE_PX + PHOTO_POINTER_PX;
/** A ride smaller than this on the map is looked at more closely, if there is time for it. */
const LEAST_SIZE_PX = 60;
const LEAST_SECONDS = 4;
const CLOSER_BY = 4;

/** @typedef {import('../lib/replayTimeline.js').Span & { colour: string, dashed: boolean }} Ridden */
/** @typedef {{ share: number, image: HTMLImageElement }} Shown a picture, and after how much of the way */

const pane = map.createPane(PANE);
const renderer = L.canvas({ pane: PANE });
const layer = L.layerGroup();

/** Under the lines, over the bar. */
let padding = { paddingTopLeft: [0, 0], paddingBottomRight: [0, 0] };
/** @type {Ridden[]} */
let rides = [];
let strokes = [];
let wholeZoom = 0;
let isCloser = false;
let rider;
/** By its element, so that one that stays is not made anew. */
let pictures = new Map();

const boundsOf = (spans) => L.latLngBounds(spans.flatMap(({ way }) => way.lines).flat());

function lookAt(spans, maxZoom) {
  const bounds = boundsOf(spans);
  if (!bounds.isValid()) return;
  whenCameraFree((moveOptions) => map.fitBounds(bounds, { ...padding, maxZoom, ...moveOptions }));
}

function roomAround(controls) {
  const mapBox = map.getContainer().getBoundingClientRect();
  const below = mapBox.bottom - controls.getBoundingClientRect().top + SIDE_PX;
  const above = Math.min(MOST_ROOM_ABOVE_PX, (mapBox.height - below) / 2);
  return { paddingTopLeft: [SIDE_PX, above], paddingBottomRight: [SIDE_PX, below] };
}

function strokesOf({ colour, dashed }) {
  const shared = { renderer, pane: PANE, interactive: false };
  return [
    L.polyline([], { ...shared, color: '#fff', weight: LINE_WEIGHT + 2 * CASING_PX }),
    L.polyline([], { ...shared, color: colour, weight: LINE_WEIGHT, ...strokeOf({ dashed }) }),
  ];
}

/** @param {{ spans: Ridden[], controls: HTMLElement }} replay `controls`: lie over the lower edge of the map */
export function openReplayMap({ spans, controls }) {
  rides = spans;
  map.invalidateSize({ animate: false });
  map.getContainer().classList.add('replaying');
  strokes = spans.map(strokesOf);
  strokes.flat().forEach((stroke) => layer.addLayer(stroke));
  layer.addTo(map);
  padding = roomAround(controls);
  isCloser = false;
  whenCameraFree(() => {
    const bounds = boundsOf(rides);
    if (!bounds.isValid()) return;
    map.fitBounds(bounds, { ...padding, animate: false });
    wholeZoom = map.getZoom();
  });
}

function isTiny({ way, fromSecond, toSecond }) {
  if (way.lines.length === 0 || toSecond - fromSecond < LEAST_SECONDS) return false;
  const bounds = boundsOf([{ way }]);
  const size = map
    .project(bounds.getSouthEast(), wholeZoom)
    .subtract(map.project(bounds.getNorthWest(), wholeZoom));
  return Math.max(size.x, size.y) < LEAST_SIZE_PX;
}

/** Moves the map for a ride that would be a dot on it, and back after it; else it stays where it is. */
export function lookAtRide(index) {
  const isNow = isTiny(rides[index]);
  if (isNow) lookAt([rides[index]], wholeZoom + CLOSER_BY);
  else if (isCloser) lookAt(rides, wholeZoom);
  isCloser = isNow;
}

/** Lines that are ridden, or not begun, are drawn once. */
function drawLines({ index, share }) {
  strokes.forEach((both, at) => {
    const { way } = rides[at];
    const isWhole = at < index || share === 1;
    const lines = isWhole ? way.lines : wayUntil(way, share).lines;
    const drawn = at > index ? [] : lines;
    for (const stroke of both) {
      if (stroke.drawn !== drawn && !(drawn.length === 0 && stroke.isEmpty())) {
        stroke.setLatLngs(drawn);
        stroke.drawn = drawn;
      }
    }
  });
}

function drawRider({ way, colour }, share) {
  if (way.lines.length === 0) return;
  const { here } = wayUntil(way, share);
  if (!rider) {
    const dot = document.createElement('span');
    dot.className = 'replay-rider';
    const icon = L.divIcon({ className: 'replay-place', html: dot, iconSize: [0, 0] });
    rider = L.marker(here, { icon, interactive: false, keyboard: false, zIndexOffset: 2000 });
    layer.addLayer(rider);
  }
  rider.setLatLng(here);
  rider.getElement().firstElementChild.style.setProperty('--line-colour', colour);
}

function pictureAt(image, here) {
  const icon = L.divIcon({
    className: 'replay-photo',
    html: image,
    iconSize: [PHOTO_SIZE_PX, PHOTO_SIZE_PX + PHOTO_POINTER_PX],
    iconAnchor: [PHOTO_SIZE_PX / 2, PHOTO_SIZE_PX + PHOTO_POINTER_PX],
  });
  return L.marker(here, { icon, interactive: false, keyboard: false, zIndexOffset: 3000 });
}

function drawPictures({ way }, shown) {
  const images = shown.map(({ image }) => image);
  for (const [image, marker] of pictures) {
    if (images.includes(image)) continue;
    layer.removeLayer(marker);
    pictures.delete(image);
  }
  for (const { image, share } of shown) {
    if (pictures.has(image)) continue;
    const here = way.lines.length > 0 ? wayUntil(way, share).here : map.getCenter();
    const marker = pictureAt(image, here);
    pictures.set(image, marker);
    layer.addLayer(marker);
  }
}

/** @param {{ index: number, share: number, shown: Shown[] }} moment as `replayAt` answers it, with the pictures that are to be seen */
export function drawMoment({ index, share, shown }) {
  drawLines({ index, share });
  drawRider(rides[index], share);
  drawPictures(rides[index], shown);
}

export function closeReplayMap() {
  layer.remove();
  layer.clearLayers();
  map.getContainer().classList.remove('replaying');
  rides = [];
  strokes = [];
  rider = undefined;
  pictures = new Map();
}

// A canvas over that of the lines would take their taps.
pane.style.pointerEvents = 'none';
