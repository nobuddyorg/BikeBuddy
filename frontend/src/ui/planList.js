import { formatCount, formatDistance, formatDuration } from '../lib/format.js';
import { MAX_PLANS } from '../lib/plans.js';
import { plansViewState } from '../lib/sidebarView.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { state } from './state.js';
import { loadPlans } from './planData.js';
import { removePlan } from './planRemoval.js';
import { openPlan } from './planner.js';
import { detachPlan } from './plannerSave.js';

const t = i18n.t;

// A plan saved while no route was found has no figures.
function figures({ distanceKm, durationSeconds }) {
  if (distanceKm === undefined) return '';
  const locale = i18n.intlLocale();
  return t('plans.meta', {
    distance: formatDistance(distanceKm, locale),
    duration: formatDuration(durationSeconds, locale),
  });
}

async function openFromRow(button, planId) {
  button.setAttribute('aria-busy', 'true');
  await openPlan(planId);
  button.removeAttribute('aria-busy');
}

// The plan that took that place, else the last one.
function focusPlanAt(index) {
  const rows = [...dom.planList.querySelectorAll('.plan-item')];
  (rows[index] ?? rows.at(-1) ?? dom.planRouteButton).focus();
}

// Only in a full list: an open plan has its own button, but opening one costs the unsaved draft
// this makes room for.
function deleteButton(plan) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-ghost plan-delete-btn';
  button.dataset.testid = 'plan-delete';
  button.setAttribute('aria-label', t('plans.deleteAria', { name: plan.name }));
  button.textContent = '✕';
  button.addEventListener('click', () => {
    const index = state.plans.indexOf(plan);
    detachPlan(plan.id);
    removePlan(plan);
    focusPlanAt(index);
  });
  return button;
}

function planRow(plan) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'plan-item';
  button.dataset.testid = 'plan-item';
  button.title = plan.name; // the full name, for the ellipsis-truncated row
  button.append(
    dom.createTextSpan('tour-item-name', plan.name),
    dom.createTextSpan('tour-item-meta', figures(plan)),
  );
  button.addEventListener('click', () => openFromRow(button, plan.id));
  const row = document.createElement('li');
  row.append(button);
  if (state.plans.length >= MAX_PLANS) row.append(deleteButton(plan));
  return row;
}

export function renderPlans() {
  const { plans, plansLoaded, plansLoadFailed } = state;
  const { loading, failed, empty, countKnown } = plansViewState({
    plansLoaded,
    plansLoadFailed,
    planCount: plans.length,
  });
  dom.setVisible(dom.plansLoading, loading);
  dom.setVisible(dom.plansLoadError, failed);
  dom.setVisible(dom.plansFailedMark, failed);
  dom.setVisible(dom.noPlansState, empty);
  dom.setVisible(dom.planCountBadge, countKnown);
  dom.planCountBadge.textContent = formatCount(plans.length, i18n.intlLocale());
  dom.planList.replaceChildren(...plans.map(planRow));
}

async function retryPlans() {
  await loadPlans();
  // Loaded, the button that had the focus is gone.
  if (!state.plansLoadFailed) focusPlanAt(0);
}

export function setupPlanList() {
  dom.retryPlansButton.addEventListener('click', retryPlans);
}
