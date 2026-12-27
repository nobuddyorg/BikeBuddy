import { groupByProximity, fanOffsets } from '../lib/pinLayout.js';
import { geotaggedImages, indexOfImage, photosWithin } from '../lib/images.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { map, mapBoundsPlain } from './map.js';
import { setVisible, pinToggle } from './dom.js';
import { openLightbox } from './lightbox.js';
import { toast } from './toast.js';

const t = i18n.t;
const L = window.L;

const PIN_GROUP_THRESHOLD_PX = 34;
const PIN_FAN_RADIUS_PX = 23;
const PIN_MIN_ZOOM = 7;
const PIN_SIZE_PX = 40;
// The height .photo-pin::after shows below the photo.
const PIN_POINTER_PX = 8;
// Pins just off-screen are placed too, so a short pan shows them before the next render (#580).
const PIN_VIEW_MARGIN = 0.25;

const isCollectionShown = () => state.openCollectionId !== '' && state.selectedTourId === null;

// An open collection has only the photos of its own tours.
function shownTours() {
  if (!isCollectionShown()) return state.tours;
  const { tourIds = [] } = state.collections.find(({ id }) => id === state.openCollectionId) ?? {};
  return state.tours.filter(({ id }) => tourIds.includes(id));
}

const shownPhotos = () =>
  geotaggedImages({ tours: shownTours(), selectedTourId: state.selectedTourId });

// From a collection a photo is chosen, never deleted.
async function openPhotos(photos, index) {
  if (!isCollectionShown()) {
    openLightbox(photos, index);
    return;
  }
  const { openCollectionPhotos } = await import('./collectionPhotos.js');
  openCollectionPhotos(
    photos.map((photo) => ({ ...photo, imageId: photo.id })),
    index,
  );
}

// L.divIcon's element form: img.src is a property write, never parsed markup.
function photoPinIcon({ thumbUrl, url }) {
  const image = document.createElement('img');
  // Off-screen pins wait until they are panned into view; decoding never blocks a zoom frame.
  image.loading = 'lazy';
  image.decoding = 'async';
  image.src = thumbUrl || url;
  image.alt = t('lightbox.imgAlt');
  // Photos older than thumbnails have a signed thumbUrl to a missing blob.
  if (thumbUrl) image.addEventListener('error', () => (image.src = url), { once: true });
  return L.divIcon({
    className: 'photo-pin',
    html: image,
    iconSize: [PIN_SIZE_PX, PIN_SIZE_PX + PIN_POINTER_PX],
    iconAnchor: [PIN_SIZE_PX / 2, PIN_SIZE_PX + PIN_POINTER_PX],
  });
}

// Kept across renders: recreating markers made the pin images flicker on every zoom step.
const pinMarkers = new Map();

export function clearPins() {
  if (state.pinLayer) {
    map.removeLayer(state.pinLayer);
    state.pinLayer = null;
  }
  pinMarkers.clear();
}

function createPinMarker(photo, position) {
  const marker = L.marker(position, { icon: photoPinIcon(photo) });
  // Leaflet builds the marker element on add, so the hook is set there.
  marker.on('add', () => {
    marker.getElement().dataset.testid = 'photo-pin';
  });
  marker.on('click', () => {
    const photos = shownPhotos();
    openPhotos(photos, indexOfImage(photos, photo.id));
  });
  return marker;
}

// Grouped in screen pixels, so pins separate and re-collapse as the user zooms.
function pinPositions(photos) {
  const zoom = map.getZoom();
  const points = photos.map((photo) => ({
    ...map.project([photo.lat, photo.lon], zoom),
    photo,
  }));
  return groupByProximity(points, PIN_GROUP_THRESHOLD_PX).flatMap((group) => {
    const offsets = fanOffsets(group.length, PIN_FAN_RADIUS_PX);
    return group.map((point, index) => {
      const [offsetX, offsetY] = offsets[index];
      return {
        photo: point.photo,
        position: map.unproject([point.x + offsetX, point.y + offsetY], zoom),
      };
    });
  });
}

/** Whether the lines share the map with them. */
export const showsPins = () => state.showPins && !state.planning && shownPhotos().length > 0;

/** Without a word, a switch that shows nothing looks broken. */
export function explainHiddenPins() {
  if (state.showPins && map.getZoom() < PIN_MIN_ZOOM) toast(t('toast.pinsZoomIn'));
}

// Below PIN_MIN_ZOOM unrelated tours' photos crowd into one fan, so pins are hidden.
export function renderPins() {
  if (state.planning) return;
  const photos = shownPhotos();
  setVisible(pinToggle, photos.length > 0);
  if (!state.showPins || photos.length === 0 || map.getZoom() < PIN_MIN_ZOOM) {
    clearPins();
    return;
  }

  const shownIds = new Set();
  const added = [];
  for (const { photo, position } of pinPositions(
    photosWithin(photos, mapBoundsPlain(PIN_VIEW_MARGIN)),
  )) {
    shownIds.add(photo.id);
    const existing = pinMarkers.get(photo.id);
    if (existing) {
      existing.setLatLng(position);
      continue;
    }
    const marker = createPinMarker(photo, position);
    pinMarkers.set(photo.id, marker);
    added.push(marker);
  }

  for (const [photoId, marker] of pinMarkers) {
    if (shownIds.has(photoId)) continue;
    state.pinLayer?.removeLayer(marker);
    pinMarkers.delete(photoId);
  }

  if (!state.pinLayer) state.pinLayer = L.layerGroup().addTo(map);
  added.forEach((marker) => state.pinLayer.addLayer(marker));
}
