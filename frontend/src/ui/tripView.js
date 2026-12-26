// What an open trip shows: its plan, Today, or what was ridden of it. The switch between them, and the
// address of each; todayEntry.js and lookBackEntry.js say when theirs is offered and draw it.
import { setVisible } from './dom.js';
import { announce, TRIP_CHANGED } from './events.js';
import { showLookBackButton } from './lookBackDom.js';
import { syncUrl } from './router.js';
import { state } from './state.js';
import { showPlanButton, showTodayButton } from './todayDom.js';
import { tripContent, tripPanel, tripView } from './tripDom.js';

/** @typedef {'' | 'today' | 'look-back'} View '' is the plan, which is always there */

/** @type {{ view: View, button: HTMLElement }[]} */
const VIEWS = [
  { view: 'today', button: showTodayButton },
  { view: '', button: showPlanButton },
  { view: 'look-back', button: showLookBackButton },
];

/** @type {Set<View>} beside the plan */
const offered = new Set();
/** What is still being drawn of the view that was chosen last. @type {Promise<unknown>} */
let drawing = Promise.resolve();

/** @param {View} view */
export const isView = (view) => state.tripView === view;

/** Shows the parts of the present view, and which one it is. */
function showParts() {
  setVisible(tripView, offered.size > 0);
  setVisible(tripContent, isView(''));
  for (const { view, button } of VIEWS) {
    button.setAttribute('aria-pressed', String(isView(view)));
    if (view) {
      setVisible(button, offered.has(view));
      // What belongs to the plan makes room (css/today.css, css/look-back.css).
      tripPanel.classList.toggle(`shows-${view}`, isView(view));
    }
  }
}

/** Goes to a view, with its address, and draws nothing. @param {View} view */
export function goToView(view) {
  if (isView(view)) return;
  state.tripView = view;
  syncUrl();
}

/** Back to the plan, if this view is shown. @param {View} view */
export const leaveView = (view) => isView(view) && goToView('');

/** Called on each drawing of the trip. @param {View} view @param {boolean} isOffered without it a trip that shows it goes to its plan */
export function offerView(view, isOffered) {
  if (isOffered) offered.add(view);
  else {
    offered.delete(view);
    leaveView(view);
  }
  showParts();
}

/** The panel closes, or opens another trip. */
export function forgetViews() {
  offered.clear();
  setVisible(tripView, false);
  for (const { view } of VIEWS) if (view) tripPanel.classList.remove(`shows-${view}`);
}

/** Where a view loads its screen first, the switch stays in sight until that is there. @param {Promise<unknown>} drawn */
export const viewIsDrawing = (drawn) => (drawing = drawn);

/** @param {View} view */
async function choose(view) {
  if (isView(view)) return;
  goToView(view);
  // The map has other lines and other pins for each of them.
  announce(TRIP_CHANGED);
  await drawing;
  // The browser holds on to what it showed before, which would leave the switch below the map.
  tripPanel.scrollIntoView();
}
for (const { view, button } of VIEWS) button.addEventListener('click', () => choose(view));
