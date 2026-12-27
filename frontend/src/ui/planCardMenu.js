// What else the card of a saved plan offers: the ride it became, and a trip it can be a day of.
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { wirePanelMenu } from './panelMenu.js';
import { askWhetherRidden, isSavedSince, replacePlan, uploadPlannedRoute } from './planAsRide.js';
import { detachPlan } from './plannerEntry.js';
import { lazily } from './screens.js';
import { loadTours } from './sidebar.js';
import { showTab } from './sidebarTabs.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { selectNewTour } from './tourPanel.js';
import { openUploadForPlan } from './uploadModal.js';

const t = i18n.t;

const loadPlanAsDay = lazily(() => import('./planAsDay.js'));

// The upload of a planned route on its way, which a second press must not repeat.
let isMarking = false;

/** The planner may hold the same plan: what is left of it there is a plan of its own. */
async function giveWayToRide(plan, tourIds) {
  const isGone = !isSavedSince(plan) && (await replacePlan(plan, tourIds));
  if (isGone) detachPlan(plan.id);
  showTab('done');
  return isGone;
}

const uploadRide = (plan) =>
  openUploadForPlan({
    planId: plan.id,
    name: plan.name,
    onUploaded: (tourIds) => giveWayToRide(plan, tourIds),
  });

async function storeAsRide(plan) {
  const { tour, problem } = await uploadPlannedRoute(plan);
  if (!tour) {
    toast(t('toast.problemWith', { name: plan.name, problem }), { type: 'error' });
    return;
  }
  if (await giveWayToRide(plan, [tour.id])) toast(t('toast.planDone'), { type: 'success' });
  await loadTours();
  await selectNewTour(tour.id);
}

async function markDone(plan) {
  if (isMarking || !(await askWhetherRidden(plan))) return;
  isMarking = true;
  try {
    await storeAsRide(plan);
  } finally {
    isMarking = false;
  }
}

/** @param {{ plan: () => import('./planAsRide.js').Plan, close: () => void }} card `plan` as stored, while it is shown */
export function setupPlanCardMenu({ plan, close }) {
  const useAsDay = async (shown) => {
    const { offerPlanAsDay } = await loadPlanAsDay();
    await offerPlanAsDay({ plan: shown, isShown: () => state.openPlan.id === shown.id, close });
  };
  wirePanelMenu({
    trigger: dom.planCardMenuButton,
    menu: dom.planCardMenuList,
    container: dom.planCardMenu,
    actions: [
      [dom.planCardUploadRideButton, () => uploadRide(plan())],
      [dom.planCardMarkDoneButton, () => markDone(plan())],
      [dom.planCardAsDayButton, () => useAsDay(plan())],
    ],
  });
}
