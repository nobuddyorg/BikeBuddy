// Dragging in the list of an open trip: a day to another place, a stop within its day. The menus do the
// same without dragging.
import { dayMove, dropPlace } from '../lib/dayOffers.js';
import { moveStop } from '../lib/planner.js';
import * as dom from './tripDom.js';
import { panelScrollArea } from './panelScroll.js';
import { createRowDrag } from './rowDrag.js';
import { moveDayBy, moveStopTo } from './tripMoves.js';
import { trip } from './tripStore.js';

// The numbers belong to the days: they are given anew once it is dropped.
const NO_PARTS = ':not(*)';

const scrollArea = () => panelScrollArea(dom.tripPanel);

const dayDrag = createRowDrag({ list: dom.tripDays, placeParts: NO_PARTS, scrollArea });

/** The days a row of the list stands for: none for a night, several for days of rest in a row. */
const dayIdsOf = (row) => row.dataset.dayIds?.split(' ') ?? [];

/** Whether a row is on its way: the list is not drawn anew under it. */
export const isDragging = () =>
  dom.tripDays.classList.contains('reordering') ||
  dom.tripDays.querySelector('.reordering') !== null;

function dropDay({ dayId, from, to }) {
  const dayIdsBefore = moveStop([...dom.tripDays.children], { from, to })
    .slice(0, to)
    .flatMap(dayIdsOf);
  const toIndex = dropPlace(trip(), { dayId, dayIdsBefore });
  moveDayBy({ dayId, move: dayMove(trip(), { dayId, toIndex }) });
}

/** @param {{ dayId: string, row: HTMLElement, button: HTMLElement, grip: HTMLElement }} parts */
export const bindDayDrag = ({ dayId, ...parts }) =>
  dayDrag({ ...parts, onMove: ({ from, to }) => dropDay({ dayId, from, to }) });

/** For the list of stops of one day. @param {HTMLElement} list */
export function createStopDrag(list) {
  const bind = createRowDrag({ list, placeParts: NO_PARTS, scrollArea });
  return ({ row, button, grip, stopId }) =>
    bind({ row, button, grip, onMove: ({ to }) => moveStopTo({ stopId, index: to }) });
}
