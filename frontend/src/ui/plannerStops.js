import { stopPlace } from '../lib/planner.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { bindStopDrag } from './plannerStopDrag.js';

const t = i18n.t;

const KEY_STEPS = { ArrowUp: -1, ArrowDown: 1 };

// Rebuilding the rows takes the focused button with it. Its successor keeps a keyboard user in place
// and the page from jumping; the heading takes over once no stop is left.
export function focusStop(index) {
  const rows = [...dom.plannerStops.children];
  const nearest = rows.at(Math.min(index, rows.length - 1));
  (nearest?.querySelector('.planner-stop-main') ?? dom.plannerTitle).focus();
}

function createGrip() {
  const grip = document.createElement('span');
  grip.className = 'planner-stop-grip';
  grip.dataset.testid = 'planner-stop-grip';
  grip.append(dom.createIcon('grip'));
  return grip;
}

function createNumber(index) {
  const number = dom.createTextSpan('planner-stop-number', String(index + 1));
  number.setAttribute('aria-hidden', 'true');
  return number;
}

function createPlaceText({ stop, label }) {
  const text = document.createElement('span');
  text.className = 'planner-stop-text';
  const place = dom.createTextSpan('planner-stop-place', stopPlace(stop, i18n.intlLocale()));
  place.dataset.testid = 'planner-stop-place';
  // The space keeps the two apart in the button's name.
  text.append(dom.createTextSpan('planner-stop-name', label), ' ', place);
  return text;
}

function createStopButton({ stop, label, index, selected, onMove, onSelect }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'planner-stop-main';
  button.dataset.testid = 'planner-stop-main';
  button.setAttribute('aria-pressed', String(selected));
  button.setAttribute('aria-describedby', dom.plannerOrderHint.id);
  button.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown');
  button.append(createNumber(index), createPlaceText({ stop, label }));
  button.addEventListener('click', () => onSelect(index));
  button.addEventListener('keydown', (event) => {
    if (!(event.key in KEY_STEPS)) return;
    // The key would scroll the page as well.
    event.preventDefault();
    onMove({ from: index, to: index + KEY_STEPS[event.key] });
  });
  return button;
}

function createRemoveButton({ label, index, onRemove }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-ghost icon-btn planner-stop-remove';
  button.dataset.testid = 'planner-stop-remove';
  button.setAttribute('aria-label', t('planner.removeAria', { stop: label }));
  button.append(dom.createIcon('close'));
  // The second click of a double click lands on whatever row has moved under the pointer.
  button.addEventListener('click', (event) => {
    if (event.detail >= 2) return;
    onRemove(index);
    const rows = dom.plannerStops.querySelectorAll('.planner-stop-remove');
    ([...rows].at(Math.min(index, rows.length - 1)) ?? dom.plannerTitle).focus();
  });
  return button;
}

function stopRow({ stop, label, index, selected, hasOrder, onMove, onSelect, onRemove }) {
  const row = document.createElement('li');
  row.className = selected ? 'planner-stop selected' : 'planner-stop';
  row.dataset.testid = 'planner-stop';
  const button = createStopButton({ stop, label, index, selected, onMove, onSelect });
  row.append(button, createRemoveButton({ label, index, onRemove }));
  if (hasOrder) {
    const grip = createGrip();
    button.prepend(grip);
    bindStopDrag({ row, button, grip, onMove });
  }
  return row;
}

/**
 * @param {{ stops: { stop: object, label: string }[], selectedIndex: number, onMove: Function,
 *   onSelect: Function, onRemove: Function }} list
 */
export function renderStopRows({ stops, selectedIndex, ...actions }) {
  dom.plannerStops.replaceChildren(
    ...stops.map(({ stop, label }, index) =>
      stopRow({
        stop,
        label,
        index,
        selected: index === selectedIndex,
        hasOrder: stops.length > 1,
        ...actions,
      }),
    ),
  );
}

/** Rewrites only the places, so a name that arrives late takes no focus. */
export function showStopPlaces(stops) {
  const places = dom.plannerStops.querySelectorAll('.planner-stop-place');
  stops.forEach((stop, index) => {
    places[index].textContent = stopPlace(stop, i18n.intlLocale());
  });
}
