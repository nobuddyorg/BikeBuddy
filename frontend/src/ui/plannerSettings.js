import { formatDistance } from '../lib/format.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';

const t = i18n.t;

const motorwayLimitKm = () => Number(dom.plannerMotorwayInput.value);

export const plannerSettings = () => ({
  motorwayKm: motorwayLimitKm(),
  curvy: dom.plannerCurvyInput.checked,
  roundTrip: dom.plannerRoundTripInput.checked,
  avoidTolls: dom.plannerAvoidTollsInput.checked,
  avoidFerries: dom.plannerAvoidFerriesInput.checked,
});

/** What is chosen, as long as the options are folded away. */
export function renderOptions() {
  const distance = formatDistance(motorwayLimitKm(), i18n.intlLocale());
  const { curvy, roundTrip, avoidTolls, avoidFerries } = plannerSettings();
  dom.plannerMotorwayValue.textContent = distance;
  dom.plannerOptionsNow.textContent = [
    t('planner.options'),
    // The beginning of a name, without its place.
    roundTrip && t('planner.suggestedRoundTrip', { place: '' }).trim(),
    t('planner.optionMotorway', { distance }),
    curvy && !dom.plannerCurvyInput.disabled && t('planner.optionCurvy'),
    avoidTolls && t('planner.optionNoTolls'),
    avoidFerries && t('planner.optionNoFerries'),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function showSettings({ motorwayKm, curvy, roundTrip, avoidTolls, avoidFerries }) {
  dom.plannerMotorwayInput.value = motorwayKm;
  dom.plannerCurvyInput.checked = curvy;
  dom.plannerRoundTripInput.checked = roundTrip;
  dom.plannerAvoidTollsInput.checked = avoidTolls;
  dom.plannerAvoidFerriesInput.checked = avoidFerries;
  renderOptions();
}

export const resetSettings = () =>
  showSettings({
    motorwayKm: dom.plannerMotorwayInput.defaultValue,
    curvy: dom.plannerCurvyInput.defaultChecked,
    roundTrip: dom.plannerRoundTripInput.defaultChecked,
    avoidTolls: dom.plannerAvoidTollsInput.defaultChecked,
    avoidFerries: dom.plannerAvoidFerriesInput.defaultChecked,
  });

export function setupPlannerSettings({ onChange }) {
  // The browser restores fields on reload, while the plan starts fresh.
  resetSettings();
  const changed = () => {
    renderOptions();
    onChange();
  };
  dom.plannerMotorwayInput.addEventListener('input', changed);
  for (const check of [
    dom.plannerCurvyInput,
    dom.plannerRoundTripInput,
    dom.plannerAvoidTollsInput,
    dom.plannerAvoidFerriesInput,
  ]) {
    check.addEventListener('change', changed);
  }
}
