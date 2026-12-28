// What else the card of a saved plan offers: the ride it became, and a trip it can be a day of.
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { focusRowAt, rowIndex } from './listFocus.js';
import { wirePanelMenu } from './panelMenu.js';
import { openRiddenPlan } from './newRide.js';
import {
  askWhetherRidden,
  isSavedSince,
  planGpx,
  replacePlan,
  uploadPlannedRoute,
} from './planAsRide.js';
import { removePlans } from './planRemoval.js';
import { detachPlan } from './plannerEntry.js';
import { saveFile } from './saveFile.js';
import { lazily } from './screens.js';
import { showTab } from './sidebarTabs.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { openUploadForPlan } from './uploadModal.js';

const t = i18n.t;

const loadPlanAsDay = lazily(() => import('./planAsDay.js'));

// The card's side: setupPlanCardMenu sets it.
let card;
// The upload of a planned route on its way, which a second press must not repeat.
let isMarking = false;

/** The planner may hold the same plan: what is left of it there is a plan of its own. */
async function giveWayToRide(plan, tourIds) {
  const onGone = () => card.giveWay(plan.id);
  const isGone = !isSavedSince(plan) && (await replacePlan(plan, { tourIds, onGone }));
  if (isGone) detachPlan(plan.id);
  // Another tab would end a selection of plans.
  if (!state.selectMode) showTab('done');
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
  await openRiddenPlan(tour.id);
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

/** At once, as in the list; Undo brings it back as it was stored. */
function deleteCardPlan({ id }) {
  const plans = state.plans.filter((plan) => plan.id === id);
  const index = rowIndex(dom.planList, [id]);
  detachPlan(id);
  removePlans(plans);
  focusRowAt(dom.planList, Math.max(index, 0));
}

/** What needs a route is hidden without one. @param {{ hasRoute: boolean }} shown */
export function renderPlanCardMenu({ hasRoute }) {
  for (const button of [dom.planCardDownloadButton, dom.planCardMarkDoneButton])
    dom.setVisible(button, hasRoute);
}

/**
 * @param {{ plan: () => import('./planAsRide.js').Plan, close: () => void, giveWay: (planId: string) => void }} cardSide
 *   `plan` as stored, while it is shown; `giveWay` closes it for the ride that takes its place
 */
export function setupPlanCardMenu(cardSide) {
  card = cardSide;
  const { plan, close } = card;
  const useAsDay = async (shown) => {
    const { offerPlanAsDay } = await loadPlanAsDay();
    await offerPlanAsDay({ plan: shown, isShown: () => state.openPlan.id === shown.id, close });
  };
  wirePanelMenu({
    trigger: dom.planCardMenuButton,
    menu: dom.planCardMenuList,
    container: dom.planCardMenu,
    actions: [
      [dom.planCardDownloadButton, () => saveFile(planGpx(plan()))],
      [dom.planCardUploadRideButton, () => uploadRide(plan())],
      [dom.planCardMarkDoneButton, () => markDone(plan())],
      [dom.planCardAsDayButton, () => useAsDay(plan())],
      [dom.planCardDeleteButton, () => deleteCardPlan(plan())],
    ],
  });
}
