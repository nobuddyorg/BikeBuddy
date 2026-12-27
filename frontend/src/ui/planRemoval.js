import { MAX_PLANS, planKey, withoutPlan, withPlan } from '../lib/plans.js';
import { runWithConcurrency } from '../lib/concurrency.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { commitPending, pendingKeys, scheduleUndoable } from './undoableAction.js';
import { showPlans } from './planData.js';
import { deletePlan } from './plannerRequests.js';
import { focusTourRow } from './listFocus.js';

const t = i18n.t;

const DELETE_CONCURRENCY = 3;

/** Takes plans off the list at once; they are deleted once the Undo window ends. */
export function removePlans(summaries) {
  const putBack = (plans) => {
    if (state.user) showPlans(plans.reduce(withPlan, state.plans));
  };
  showPlans(summaries.reduce((plans, { id }) => withoutPlan(plans, id), state.plans));
  scheduleUndoable({
    keys: summaries.map(({ id }) => planKey(id)),
    message: t('toast.plansDeleted', { count: summaries.length }),
    commit: async () => {
      const outcomes = await runWithConcurrency({
        items: summaries,
        limit: DELETE_CONCURRENCY,
        worker: ({ id }) => deletePlan(id),
      });
      const failed = outcomes.filter(({ value }) => !value).map(({ item }) => item);
      if (failed.length === 0) return;
      putBack(failed);
      toast(t('toast.plansDeleteError', { count: failed.length }), { type: 'error' });
    },
    revert: () => {
      putBack(summaries);
      focusTourRow(summaries[0].id);
    },
  });
}

/** The API counts a deleted plan until its DELETE, so at the limit that goes out before a new plan. */
export async function makeRoomForPlan() {
  const removals = [...pendingKeys()].filter((key) => key.startsWith(planKey('')));
  if (state.plans.length + removals.length >= MAX_PLANS) await commitPending(removals);
}
