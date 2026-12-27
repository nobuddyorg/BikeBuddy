// While there is no network, what needs one says so instead of failing: it can still be reached with the
// keyboard, looks disabled, and a tap gives the reason.
import { OFFLINE_CHANGED, whenAnnounced } from './events.js';
import * as i18n from './i18n.js';
import { offline } from './offlineState.js';
import { toast } from './toast.js';

const t = i18n.t;

const REASON_ID = 'needs-network';
const NEEDS_NETWORK = [
  ...[
    '#btn-upload',
    '#btn-upload-sidebar',
    '#btn-upload-map',
    '#btn-submit-upload',
    '#btn-plan-route',
  ],
  ...['#btn-new-trip', '#btn-trip-from-selected', '#btn-new-collection', '#btn-delete-collection'],
  ...['#btn-plan-first', '#btn-collection-first'],
  ...['#btn-day-choose-ride', '#btn-day-mark', '[data-testid="waiting-add"]'],
  ...['#btn-copy-trip', '#btn-delete-trip', '#btn-day-to-plans', '#btn-line-other-road'],
  ...['#btn-new-trip-draft', '#btn-day-nearby', '#btn-line-nearby', '#btn-day-suggest-loop'],
  ...['#btn-show-draft', '#btn-create-draft'],
  ...['#btn-search-nearby', '[data-testid="trip-find-fuel"]'],
  ...['#btn-hotels-nearby', '#btn-rain-map', '#btn-retry-weather', '[data-testid="place-search"]'],
  ...['#btn-take-over-list', '#btn-find-loops'],
  ...['#btn-retry-tours', '#btn-retry-map', '#btn-retry-detail', '#btn-retry-plans'],
  ...['#btn-retry-collections', '#btn-retry-collection', '#btn-retry-trip', '#btn-retry-check'],
].join();

function createReason() {
  const reason = document.createElement('p');
  reason.id = REASON_ID;
  // Read as a description all the same.
  reason.hidden = true;
  document.body.append(reason);
  return reason;
}
const reason = createReason();
const reasonText = () => t(offline.needsSignIn() ? 'offline.signIn' : 'offline.needsNetwork');

/** What each of them was described by before. @type {Map<Element, string>} */
const marked = new Map();

function mark(element) {
  if (marked.has(element)) return;
  const describedBy = element.getAttribute('aria-describedby') ?? '';
  marked.set(element, describedBy);
  element.setAttribute('aria-disabled', 'true');
  element.classList.add('needs-network');
  element.setAttribute('aria-describedby', `${describedBy} ${REASON_ID}`.trim());
}

function unmark(element, describedBy) {
  element.removeAttribute('aria-disabled');
  element.classList.remove('needs-network');
  if (describedBy) element.setAttribute('aria-describedby', describedBy);
  else element.removeAttribute('aria-describedby');
}

const markAll = () => document.querySelectorAll(NEEDS_NETWORK).forEach(mark);
// Dialogs draw their search fields only when they open.
const drawing = new MutationObserver(markAll);

/** Before the control itself hears of it. @param {Event} event */
function refuse(event) {
  const target = /** @type {Element} */ (event.target);
  const isRefused =
    event.type === 'submit'
      ? // Its button may stand in the foot of a dialog.
        [...target.elements].some((control) => control.matches('[type="submit"].needs-network'))
      : target.closest('.needs-network');
  if (!isRefused) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  toast(reasonText());
}

function render() {
  if (offline.since()) {
    reason.textContent = reasonText();
    markAll();
    drawing.observe(document.body, { childList: true, subtree: true });
    return;
  }
  drawing.disconnect();
  marked.forEach((describedBy, element) => unmark(element, describedBy));
  marked.clear();
}

document.addEventListener('click', refuse, { capture: true });
document.addEventListener('submit', refuse, { capture: true });
whenAnnounced(OFFLINE_CHANGED, render);
render();
