import { formatDistance } from '../lib/format.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';

const t = i18n.t;

const motorwayLimitKm = () => Number(dom.plannerMotorwayInput.value);

export const plannerSettings = () => ({
  motorwayKm: motorwayLimitKm(),
  curvy: dom.plannerCurvyInput.checked,
  roundTrip: dom.plannerRoundTripInput.checked,
});

/** What is chosen, as long as the options are folded away. */
export function renderOptions() {
  const distance = formatDistance(motorwayLimitKm(), i18n.intlLocale());
  const { curvy, roundTrip } = plannerSettings();
  dom.plannerMotorwayValue.textContent = distance;
  dom.plannerOptionsNow.textContent = [
    t('planner.options'),
    // The beginning of a name, without its place.
    roundTrip && t('planner.suggestedRoundTrip', { place: '' }).trim(),
    t('planner.optionMotorway', { distance }),
    curvy && !dom.plannerCurvyInput.disabled && t('planner.optionCurvy'),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function showSettings({ motorwayKm, curvy, roundTrip }) {
  dom.plannerMotorwayInput.value = motorwayKm;
  dom.plannerCurvyInput.checked = curvy;
  dom.plannerRoundTripInput.checked = roundTrip;
  renderOptions();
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
  const changed = () => {
    renderOptions();
    onChange();
  };
  dom.plannerMotorwayInput.addEventListener('input', changed);
  dom.plannerCurvyInput.addEventListener('change', changed);
  dom.plannerRoundTripInput.addEventListener('change', changed);
}
