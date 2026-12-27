// Dragging the line of the route with the mouse: it gets a stop where it is let go. A finger pans the map.
import { exceedsTolerance } from '../lib/gestures.js';
import { createClickGuard } from './clickGuard.js';
import { map, MOUSE_MARGIN_PX, positionOf } from './map.js';
import { placeOnLine } from './plannerMap.js';

const L = window.L;

// Less is a press on the line, which is a tap there.
const START_TOLERANCE_PX = 4;
const DOT_SIZE_PX = 14;
// What lies over the line has a use of its own.
const ABOVE_LINE = '.leaflet-marker-icon, .leaflet-control';

const container = map.getContainer();
const guardAgainstReleaseClick = createClickGuard({ scope: container });
const noop = () => {};

const dot = L.marker([0, 0], {
  icon: L.divIcon({ className: 'planner-line-dot', iconSize: [DOT_SIZE_PX, DOT_SIZE_PX] }),
  interactive: false,
  keyboard: false,
});
dot.on('add', () => {
  dot.getElement().dataset.testid = 'planner-line-dot';
});

let endDrag = noop;

function showDot(place) {
  dot.setLatLng(place).addTo(map);
  container.classList.add('over-planned-line');
}

function hideDot() {
  dot.remove();
  container.classList.remove('over-planned-line');
}

const isOnMap = (event) =>
  L.bounds([0, 0], map.getSize()).contains(map.mouseEventToContainerPoint(event));

/** Puts the line back, whatever is under way. */
export function leaveLine() {
  endDrag();
  hideDot();
}

function followPointer({ pressed, onReleased }) {
  const listening = new AbortController();
  let isDragged = false;
  // Else the map would move along.
  map.dragging.disable();
  container.classList.add('dragging-planned-line');

  endDrag = () => {
    endDrag = noop;
    listening.abort();
    map.dragging.enable();
    container.classList.remove('dragging-planned-line');
  };

  const listen = (type, react) =>
    window.addEventListener(
      type,
      (event) => {
        if (event.pointerId === pressed.pointerId) react(event);
      },
      { signal: listening.signal },
    );

  listen('pointermove', (event) => {
    const moved = { dx: event.clientX - pressed.clientX, dy: event.clientY - pressed.clientY };
    isDragged ||= exceedsTolerance({ ...moved, tolerancePx: START_TOLERANCE_PX });
    if (!isDragged) return;
    showDot(map.mouseEventToLatLng(event));
  });
  listen('pointerup', (event) => {
    leaveLine();
    if (!isDragged) return;
    guardAgainstReleaseClick();
    if (isOnMap(event)) onReleased(positionOf(map.mouseEventToLatLng(event)));
  });
  listen('lostpointercapture', leaveLine);
  // Escape puts the line back; the planner stays open.
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || !isDragged) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      guardAgainstReleaseClick();
      leaveLine();
    },
    { signal: listening.signal, capture: true },
  );
  container.setPointerCapture(pressed.pointerId);
}

/**
 * @param {{ canDrag: () => boolean, indexAt: (place: object) => number,
 *   onDropped: (index: number, stop: { lat: number, lon: number }) => void }} planner `indexAt`: where
 *   in the list a stop belongs that is dragged from there
 */
export function setupLineDrag({ canDrag, indexAt, onDropped }) {
  const placeUnder = (event) => {
    if (event.pointerType !== 'mouse' || !canDrag()) return null;
    if (event.target.closest(ABOVE_LINE)) return null;
    return placeOnLine(map.mouseEventToContainerPoint(event), MOUSE_MARGIN_PX);
  };

  container.addEventListener('pointermove', (event) => {
    if (endDrag !== noop) return;
    const place = event.buttons === 0 ? placeUnder(event) : null;
    if (place) showDot(place);
    else hideDot();
  });
  container.addEventListener('pointerleave', () => {
    if (endDrag === noop) hideDot();
  });
  container.addEventListener('pointerdown', (event) => {
    // With Shift the mouse draws a box to zoom to.
    if (event.button !== 0 || event.shiftKey) return;
    const place = placeUnder(event);
    if (!place) return;
    const index = indexAt(place);
    followPointer({ pressed: event, onReleased: (stop) => onDropped(index, stop) });
  });
}
