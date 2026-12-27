import { formatCount, formatDate, formatDistance, formatDuration } from '../lib/format.js';
import { lineAmong } from '../lib/lineColours.js';
import { plansInOrder } from '../lib/plans.js';
import { plansViewState } from '../lib/sidebarView.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { focusRowAt, rowIndex } from './listFocus.js';
import { state } from './state.js';
import { offline } from './offlineState.js';
import { loadPlans } from './planData.js';
import { removePlans } from './planRemoval.js';
import { showPlan } from './planCardEntry.js';
import { detachPlan, hasChangesTo } from './plannerEntry.js';
import { confirmDialog } from './confirm.js';
import { clearSelection, enterSelectMode, isSelecting, tickRow } from './selectMode.js';
import { arePlansOnMap } from './routes.js';
import { listRow, NO_MATCH_ROW, showRows } from './listRow.js';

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

function deletePlans(plans) {
  const ids = plans.map(({ id }) => id);
  const index = rowIndex(dom.planList, ids);
  if (isSelecting('planned')) clearSelection();
  ids.forEach(detachPlan);
  removePlans(plans);
  focusRowAt(dom.planList, Math.max(index, 0));
}

/** One goes at once, as its row does; several are named first. */
export async function deleteSelectedPlans() {
  const plans = state.plans.filter(({ id }) => state.selectedPlanIds.has(id));
  const isMeant =
    plans.length === 1 ||
    (await confirmDialog({
      title: t('confirm.deletePlansCount', { count: plans.length }),
      names: plans.map(({ name }) => name),
      confirmLabel: t('common.delete'),
    }));
  if (isMeant) deletePlans(plans);
}

function planRow(plan) {
  const { id, name } = plan;
  const checked = state.selectedPlanIds.has(id);
  return listRow({
    item: { id, name, meta: rowMeta(plan) },
    status: {
      active: id === state.openPlan.id,
      selecting: isSelecting('planned'),
      checked,
      lines:
        checked && arePlansOnMap()
          ? [{ ...lineAmong(state.selectedPlanIds, id), isPlanned: true }]
          : [],
    },
    actions: {
      isSelecting: () => isSelecting('planned'),
      onOpen: (row) => openFromRow(row, id),
      onToggle: ({ isRun }) => tickRow({ id, isRun }),
      onHold: () => {
        enterSelectMode();
        tickRow({ id });
      },
      // As it is by then: the row outlives a plan that is saved again.
      onDelete: () => deletePlans(state.plans.filter((saved) => saved.id === id)),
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
  showRows(dom.planList, nothingMatches ? [NO_MATCH_ROW] : visible.map(planRow));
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
  if (!state.plansLoadFailed) focusRowAt(dom.planList, 0);
}

export function setupPlanList() {
  dom.retryPlansButton.addEventListener('click', retryPlans);
}
