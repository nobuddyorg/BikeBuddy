import { stopPlace } from '../lib/planner.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';

const t = i18n.t;

function stopButton({ testId, labelKey, label, icon, onClick }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-ghost planner-stop-button';
  button.dataset.testid = testId;
  button.setAttribute('aria-label', t(labelKey, { stop: label }));
  button.textContent = icon;
  // The second click of a double click lands on whatever row has moved under the pointer.
  button.addEventListener('click', (event) => {
    if (event.detail < 2) onClick();
  });
  return button;
}

// Rebuilding the rows takes the focused button with it. Its successor keeps a keyboard user in place
// and the page from jumping; the heading takes over once no stop is left.
function focusButton({ row, position }) {
  const rows = [...dom.plannerStops.children];
  const buttons = rows.at(Math.min(row, rows.length - 1))?.querySelectorAll('button') ?? [];
  ([...buttons].at(position) ?? dom.plannerTitle).focus();
}

export const focusStop = (index) => focusButton({ row: index, position: 0 });

function stopRow({ stop, label, index, onMoveUp, onRemove }) {
  const row = document.createElement('li');
  row.className = 'planner-stop';
  row.dataset.testid = 'planner-stop';
  const text = document.createElement('div');
  text.className = 'planner-stop-text';
  const place = dom.createTextSpan('planner-stop-place', stopPlace(stop, i18n.intlLocale()));
  place.dataset.testid = 'planner-stop-place';
  text.append(dom.createTextSpan('planner-stop-name', label), place);
  row.append(text);
  if (index > 0) {
    row.append(
      stopButton({
        testId: 'planner-stop-up',
        labelKey: 'planner.moveUpAria',
        label,
        icon: '↑',
        onClick: () => {
          onMoveUp(index);
          focusStop(index - 1);
        },
      }),
    );
  }
  row.append(
    stopButton({
      testId: 'planner-stop-remove',
      labelKey: 'planner.removeAria',
      label,
      icon: '✕',
      onClick: () => {
        onRemove(index);
        focusButton({ row: index, position: -1 });
      },
    }),
  );
  return row;
}

/** @param {{ stops: { stop: object, label: string }[], onMoveUp: Function, onRemove: Function }} list */
export function renderStopRows({ stops, onMoveUp, onRemove }) {
  dom.plannerStops.replaceChildren(
    ...stops.map(({ stop, label }, index) => stopRow({ stop, label, index, onMoveUp, onRemove })),
  );
}

/** Rewrites only the places, so a name that arrives late takes no focus. */
export function showStopPlaces(stops) {
  const places = dom.plannerStops.querySelectorAll('.planner-stop-place');
  stops.forEach((stop, index) => {
    places[index].textContent = stopPlace(stop, i18n.intlLocale());
  });
}
