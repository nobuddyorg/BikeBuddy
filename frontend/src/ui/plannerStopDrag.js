import * as dom from './dom.js';
import { scrollArea } from './plannerScroll.js';
import { createRowDrag } from './rowDrag.js';

export const bindStopDrag = createRowDrag({
  list: dom.plannerStops,
  placeParts: '.planner-stop-number, .planner-stop-name',
  scrollArea,
});
