// An open trip on the map: a line for each day with a route, and what lies along it.
import { dayColours, dayNumbers } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { hideElement, mapEmptyOverlay } from './dom.js';
import { hideLines, selectLine, showLines } from './lineSelection.js';
import { ALL_TOURS_PADDING_PX, fitToPoints } from './routes.js';
import { openLineMenu } from './tripLineMenu.js';
import { clearTripPins, drawTripPins } from './tripPins.js';
import { selectedInTrip, selectInTrip } from './tripSelection.js';
import { routes, trip } from './tripStore.js';

const t = i18n.t;

let drawn = '';
let isFitted = false;

// Its points once the day was opened, before that its outline.
const pointsOf = ({ points, outline }) => points ?? outline;

/** @returns {import('./lineSelection.js').MapLine[]} the id of a line is its day's */
function linesOf() {
  const numbers = dayNumbers(trip());
  const colours = dayColours(trip());
  return [...routes()].flatMap(([dayId, { route }]) => {
    if (!route) return [];
    const number = numbers.get(dayId);
    const label = t('trip.day', { number });
    return [{ id: dayId, parts: [pointsOf(route)], ...colours.get(dayId), number, label }];
  });
}

/**
 * Draws the days anew if their lines changed, and shows the whole trip the first time.
 *
 * Still to come: the days without a route, only one line at a time in the menu, the kilometre a tap is
 * at.
 */
export function drawTrip() {
  if (state.planning || state.selectedTourId) return;
  hideElement(mapEmptyOverlay);
  const lines = linesOf();
  const key = JSON.stringify(lines);
  drawTripPins();
  if (key === drawn) return;
  drawn = key;
  showLines({
    lines,
    selected: selectedInTrip().dayId,
    onSelect: (dayId) => selectInTrip({ dayId }),
    onMenu: ({ id, x, y }) => openLineMenu({ dayId: id, km: 0, at: { x, y } }),
  });
  if (isFitted || lines.length === 0) return;
  isFitted = true;
  fitToPoints(
    lines.flatMap(({ parts }) => parts),
    ALL_TOURS_PADDING_PX,
  );
}

/** Does on the map what tripDays.js does in the list. */
export const markSelectedOnMap = () => selectLine(selectedInTrip().dayId);

export function clearTripMap() {
  drawn = '';
  isFitted = false;
  hideLines();
  clearTripPins();
}
