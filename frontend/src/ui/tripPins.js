import { map } from './map.js';

const L = window.L;

const pins = L.layerGroup();

/**
 * The start, stops, nights and ideas of the open trip as markers, on top of its lines. A tap on one
 * selects it (tripSelection.js); the night of the selected day can be dragged.
 *
 * Still to come: all of its markers.
 */
export function drawTripPins() {
  pins.clearLayers();
  pins.addTo(map);
}

export const clearTripPins = () => pins.remove();
