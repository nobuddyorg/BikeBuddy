import { planName, suggestPlanName } from '../lib/plans.js';
import * as i18n from './i18n.js';
import { plannerNameInput } from './dom.js';

// The planner's name field. A name that came from the stops follows them, the rider's own stays.

// What the field holds while its name is the suggested one.
let suggestion = '';

function suggestedName(draft) {
  const { key, params } = suggestPlanName(draft);
  return planName({ typed: '', suggested: i18n.t(key, params) });
}

export const currentName = (draft) =>
  planName({ typed: plannerNameInput.value, suggested: suggestedName(draft) });

/** Puts the name of a plan just opened into the field; `draft` is that plan. */
export function showName(name, draft) {
  plannerNameInput.value = name;
  suggestion = suggestedName(draft);
}

/** Without a name of the rider's own, the plan was stored under the suggested one. */
export function adoptName(name) {
  if (plannerNameInput.value.trim() !== '') return;
  plannerNameInput.value = name;
  suggestion = name;
}

/** For a plan the rider has changed: names of places that arrive late rename no stored one. */
export function followStops(draft) {
  if (plannerNameInput.value === '' || plannerNameInput.value !== suggestion) return;
  suggestion = suggestedName(draft);
  plannerNameInput.value = suggestion;
}

export function renderSuggestion(draft) {
  plannerNameInput.placeholder = suggestedName(draft);
}
