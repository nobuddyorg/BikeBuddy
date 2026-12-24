import { MAX_PLANS, planKey, withoutPlan, withPlan } from '../lib/plans.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { commitPending, pendingKeys, scheduleUndoable } from './undoableAction.js';
import { showPlans } from './planData.js';
import { deletePlan } from './plannerRequests.js';

const t = i18n.t;

/** Takes a plan off the list at once; its DELETE waits for the Undo window. */
export function removePlan(summary) {
  const putBack = () => {
    if (state.user) showPlans(withPlan(state.plans, summary));
  };
  showPlans(withoutPlan(state.plans, summary.id));
  scheduleUndoable({
    keys: [planKey(summary.id)],
    message: t('toast.planDeleted'),
    commit: async () => {
      if (await deletePlan(summary.id)) return;
      putBack();
      toast(t('toast.planDeleteError'), { type: 'error' });
    },
    revert: putBack,
  });
}

/** The API counts a deleted plan until its DELETE, so at the limit that goes out before a new plan. */
export async function makeRoomForPlan() {
  const removals = [...pendingKeys()].filter((key) => key.startsWith(planKey('')));
  if (state.plans.length + removals.length >= MAX_PLANS) await commitPending(removals);
}
