import * as i18n from './i18n.js';
import * as dom from './dom.js';

const t = i18n.t;

// One stop at a time can be selected: the next place found or tapped replaces it, and the arrows
// move it. They stand outside the list, so they stay under the finger while the stop moves.

const NONE = -1;

let selectedIndex = NONE;

export const selectedStopIndex = () => selectedIndex;
export const hasSelectedStop = () => selectedIndex !== NONE;

export function selectStop(index) {
  selectedIndex = index;
}

/** @returns {boolean} whether one was selected */
export function deselectStop() {
  const wasSelected = hasSelectedStop();
  selectedIndex = NONE;
  return wasSelected;
}

/** @param {{ label: string, count: number }} list the selected stop's part in the route */
export function renderSelection({ label, count }) {
  const selected = hasSelectedStop();
  dom.setVisible(dom.plannerSelected, selected);
  dom.plannerFind.classList.toggle('selecting', selected);
  dom.plannerSelectedText.textContent = selected ? t('planner.replaceHint', { stop: label }) : '';
  dom.plannerAddCentreButton.textContent = t(selected ? 'planner.useCentre' : 'planner.addCentre');
  if (!selected) return;
  const { activeElement } = document;
  dom.plannerStopUpButton.disabled = selectedIndex === 0;
  dom.plannerStopDownButton.disabled = selectedIndex === count - 1;
  // At an end of the list the pressed arrow is off, and the other one is the way back.
  if (activeElement === dom.plannerStopUpButton && activeElement.disabled) {
    dom.plannerStopDownButton.focus();
  }
  if (activeElement === dom.plannerStopDownButton && activeElement.disabled) {
    dom.plannerStopUpButton.focus();
  }
}

export function setupStopSelection({ onMove, onDone }) {
  const moveBy = (step) => onMove({ from: selectedIndex, to: selectedIndex + step });
  dom.plannerStopUpButton.addEventListener('click', () => moveBy(-1));
  dom.plannerStopDownButton.addEventListener('click', () => moveBy(1));
  dom.plannerSelectedDoneButton.addEventListener('click', onDone);
}
