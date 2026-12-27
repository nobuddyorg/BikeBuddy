import { formatCount, formatDate, formatDistance, formatDuration } from '../lib/format.js';
import { plansInOrder } from '../lib/plans.js';
import { plansViewState } from '../lib/sidebarView.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { state } from './state.js';
import { offline } from './offlineState.js';
import { loadPlans } from './planData.js';
import { removePlans } from './planRemoval.js';
import { showPlan } from './planCardEntry.js';
import { detachPlan, hasChangesTo } from './plannerEntry.js';
import { confirmDialog } from './confirm.js';
import { clearSelection, enterSelectMode, isSelecting, togglePlanSelection } from './selectMode.js';
import { createListRow, createNoMatchRow, showRows } from './listRow.js';

const t = i18n.t;

// A plan saved while no route was found has no figures. Its date is named: it is not the ride's.
function rowMeta({ id, distanceKm, durationSeconds, updatedAt }) {
  const locale = i18n.intlLocale();
  const changed = hasChangesTo(id)
    ? t('plans.unsaved')
    : t('plans.changed', { date: formatDate(updatedAt, locale) });
  if (distanceKm === undefined) return changed;
  const figures = t('plans.meta', {
    distance: formatDistance(distanceKm, locale),
    duration: formatDuration(durationSeconds, locale),
  });
  return `${figures} · ${changed}`;
}

async function openFromRow(row, planId) {
  row.setAttribute('aria-busy', 'true');
  try {
    await showPlan(planId);
  } finally {
    row.removeAttribute('aria-busy');
  }
}

async function confirmRemoval({ plans, ...question }) {
  const confirmed = await confirmDialog({ ...question, confirmLabel: t('common.delete') });
  if (!confirmed) return;
  const ids = plans.map(({ id }) => id);
  const index = dom.rowIndex(dom.planList, ids);
  clearSelection();
  ids.forEach(detachPlan);
  removePlans(plans);
  dom.focusRowAt(dom.planList, Math.max(index, 0));
}

const confirmPlanRemoval = (plan) =>
  confirmRemoval({
    title: t('confirm.deletePlanTitle'),
    message: t('confirm.deletePlanMessage', { name: plan.name }),
    plans: [plan],
  });

export async function deleteSelectedPlans() {
  const plans = state.plans.filter(({ id }) => state.selectedPlanIds.has(id));
  if (plans.length === 0) return;
  await confirmRemoval({
    title: t('confirm.deletePlansTitle'),
    message: t('confirm.deletePlansMessage', { count: plans.length }),
    names: plans.map(({ name }) => name),
    plans,
  });
}

function planRow(plan) {
  const { id, name } = plan;
  return createListRow({
    item: { id, name, meta: rowMeta(plan) },
    status: {
      active: id === state.openPlan.id,
      selecting: isSelecting('planned'),
      checked: state.selectedPlanIds.has(id),
    },
    actions: {
      onOpen: (row) => openFromRow(row, id),
      onToggle: () => togglePlanSelection(id),
      onHold: () => {
        enterSelectMode();
        togglePlanSelection(id);
      },
      onDelete: () => confirmPlanRemoval(plan),
    },
  });
}

function renderPlanRows() {
  const { plans, leftOut, sort } = state;
  const locale = i18n.intlLocale();
  const visible = plansInOrder(plans, { sort, locale }).filter(({ id }) => !leftOut.has(id));
  dom.planCountBadge.textContent =
    leftOut.size > 0
      ? t('sidebar.filteredCount', { count: visible.length, total: plans.length })
      : formatCount(plans.length, locale);
  const nothingMatches = plans.length > 0 && visible.length === 0;
  showRows(dom.planList, nothingMatches ? [createNoMatchRow()] : visible.map(planRow));
}

export function renderPlans() {
  const { plans, plansLoaded, plansLoadFailed } = state;
  const { loading, failed, empty, countKnown } = plansViewState({
    plansLoaded,
    plansLoadFailed,
    planCount: plans.length,
  });
  dom.setVisible(dom.plansLoading, loading);
  // Without a network the list column says it once for both lists (sidebar.js).
  dom.setVisible(dom.plansLoadError, failed && !offline.since());
  dom.setVisible(dom.plansFailedMark, failed && !offline.since());
  dom.setVisible(dom.noPlansState, empty);
  dom.setVisible(dom.planCountBadge, countKnown);
  renderPlanRows();
}

async function retryPlans() {
  await loadPlans();
  // Loaded, the button that had the focus is gone.
  if (!state.plansLoadFailed) dom.focusRowAt(dom.planList, 0);
}

export function setupPlanList() {
  dom.retryPlansButton.addEventListener('click', retryPlans);
}
