import { formatDistance } from '../lib/format.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';

const motorwayLimitKm = () => Number(dom.plannerMotorwayInput.value);

export const plannerSettings = () => ({
  motorwayKm: motorwayLimitKm(),
  curvy: dom.plannerCurvyInput.checked,
  roundTrip: dom.plannerRoundTripInput.checked,
});

function renderMotorwayLimit() {
  dom.plannerMotorwayValue.textContent = formatDistance(motorwayLimitKm(), i18n.intlLocale());
}

export function showSettings({ motorwayKm, curvy, roundTrip }) {
  dom.plannerMotorwayInput.value = motorwayKm;
  dom.plannerCurvyInput.checked = curvy;
  dom.plannerRoundTripInput.checked = roundTrip;
  renderMotorwayLimit();
}

export const resetSettings = () =>
  showSettings({
    motorwayKm: dom.plannerMotorwayInput.defaultValue,
    curvy: dom.plannerCurvyInput.defaultChecked,
    roundTrip: dom.plannerRoundTripInput.defaultChecked,
  });

export function setupPlannerSettings({ onChange }) {
  // The browser restores fields on reload, while the plan starts fresh.
  resetSettings();
  dom.plannerMotorwayInput.addEventListener('input', () => {
    renderMotorwayLimit();
    onChange();
  });
  dom.plannerCurvyInput.addEventListener('change', onChange);
  dom.plannerRoundTripInput.addEventListener('change', onChange);
}
