// The map beside the questions of a new trip: a tap answers them, too.
import { state } from './state.js';
import { hideElement, mapEmptyOverlay } from './dom.js';
import { TOURS_LOADED, whenAnnounced } from './events.js';
import { unlessDoubleTap } from './linePicker.js';
import { map, positionOf, showsInitialView } from './map.js';
import { clearPins } from './pins.js';
import { clearPlannerMap, drawStops, showPoints } from './plannerMap.js';
import { clearRouteLayer, fitAllTours, loadMapData } from './routes.js';

const START = { key: 'planner.start', params: {} };

/**
 * @param {{ onTap: (place: { lat: number, lon: number }) => void,
 *   onMoved: (place: { lat: number, lon: number }) => void }} answers `onMoved` when the pin of the
 *   start is dragged
 */
export function mapTaps({ onTap, onMoved }) {
  let isWaiting = () => false;

  const tap = ({ latlng }) => unlessDoubleTap(() => onTap(positionOf(latlng)));

  /** Among the rider's tours, which is also where a search then looks first. */
  async function showOwnRegion() {
    if (!isWaiting() || !showsInitialView()) return;
    await loadMapData();
    if (isWaiting() && showsInitialView() && state.tours.length > 0) fitAllTours();
  }
  // The panel can be open before a cold backend has answered with the tours.
  whenAnnounced(TOURS_LOADED, showOwnRegion);

  return {
    /** @param {() => boolean} isStartOpen whether the rider still has the whole map to choose from */
    start(isStartOpen) {
      isWaiting = isStartOpen;
      clearRouteLayer();
      clearPins();
      hideElement(mapEmptyOverlay);
      map.off('click', tap);
      map.on('click', tap);
      showOwnRegion();
    },
    stop() {
      isWaiting = () => false;
      map.off('click', tap);
      clearPlannerMap();
    },
    /** @param {{ lat: number, lon: number }} place */
    show: ({ lat, lon }) => showPoints([[lat, lon]]),
    /** @param {{ lat: number, lon: number } | null} start */
    draw: (start) =>
      drawStops({
        stops: start ? [{ stop: start, label: START }] : [],
        selectedIndex: 0,
        onMoved: (_index, place) => onMoved(place),
      }),
  };
}
