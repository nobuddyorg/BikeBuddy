import { gpxFileName } from '../lib/files.js';
import { routeToGpx } from '../lib/planner.js';
import {
  hasUnsavedChanges,
  planBody,
  planContent,
  planSummary,
  withoutPlan,
  withPlan,
} from '../lib/plans.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { collectPlanButton } from './collectionDom.js';
import { state } from './state.js';
import { confirmDialog } from './confirm.js';
import { saveFile } from './saveFile.js';
import { toast } from './toast.js';
import { loadPlans, showPlans } from './planData.js';
import { announce, NEW_PLAN_SAVING } from './events.js';
import { removePlans } from './planRemoval.js';
import { addPlan, changePlan, CONFLICT } from './planStoring.js';
import { adoptName, currentName, followStops, renderSuggestion, showName } from './plannerName.js';
import { deletePlan } from './plannerRequests.js';
import { uploadGpx } from './rideUpload.js';
import { openUploadForPlan } from './uploadModal.js';
import { lazily } from './screens.js';
import { loadTours } from './sidebar.js';
import { showTab } from './sidebarTabs.js';
import { selectNewTour } from './tourPanel.js';

const t = i18n.t;

// Changed or deleted on another device: what is on screen is now a plan of its own.
const DETACHING_STATUSES = [404, CONFLICT];

const loadPlanAsDay = lazily(() => import('./planAsDay.js'));

// The planner's side: setupPlannerSave sets it.
let planner;
// The stored plan on screen, as opened or last saved; null while it is a new one.
let saved = null;
// The id a new plan is sent with, the same on every try; empty until its first.
let newPlanId = '';
// What was sent since the last answer: the API may have stored any of it.
let unanswered = [];
// Counts the plans shown, so an answer about an earlier one leaves this one alone.
let shownCount = 0;
let sending = false;
// The save on its way, so what follows an upload does not overtake it.
let saving = Promise.resolve();
// The id that save writes to; empty once the rider has deleted that plan.
let savingId = '';

function currentPlan() {
  const draft = planner.draft();
  return { ...draft, name: currentName(draft) };
}

export const isSaved = () => saved !== null;
export const savedPlanId = () => saved?.id;
export const isUnsaved = () => hasUnsavedChanges(currentPlan(), saved);

const isInPlanner = (planId) => [saved?.id, newPlanId].includes(planId);

/** Whether the planner holds changes to this plan of the list. */
export const hasChangesTo = (planId) => isInPlanner(planId) && isUnsaved();

/** Asks first if there are changes to lose. */
export async function mayDropPlan() {
  if (!isUnsaved()) return true;
  return confirmDialog({
    title: t('planner.discardTitle'),
    message: t('planner.discardMessage', { name: currentPlan().name }),
    confirmLabel: t('planner.discard'),
  });
}

function renderTitle() {
  dom.plannerTitle.textContent = saved?.name ?? t('planner.title');
  dom.plannerTitle.title = saved?.name ?? '';
}

export function renderSaveControls() {
  const draft = planner.draft();
  const { stops, route } = draft;
  // A name changed behind a save would leave the plan unsaved once that is answered.
  if (!sending && isUnsaved()) followStops(draft);
  renderTitle();
  dom.setVisible(dom.plannerSaveForm, stops.length >= 2);
  renderSuggestion(draft);
  dom.plannerSaveButton.disabled = planner.isCalculating();
  dom.plannerSaveAsNewButton.disabled = planner.isCalculating();
  dom.setVisible(dom.plannerSaveAsNewButton, isSaved());
  dom.plannerDownloadButton.disabled = route === null;
  dom.setVisible(dom.newPlanButton, stops.length > 0 || isSaved());
  dom.setVisible(dom.plannerSavedActions, isSaved());
  // Heard by collectionList.js, which this module cannot import.
  collectPlanButton.dataset.planId = saved?.id ?? '';
  dom.plannerMarkDoneButton.disabled = route === null;
  // `disabled` would take the focus off the button just pressed; whenIdle ignores it instead.
  for (const button of [
    dom.plannerSaveButton,
    dom.plannerSaveAsNewButton,
    dom.plannerUploadRideButton,
    dom.plannerMarkDoneButton,
    dom.deletePlanButton,
  ]) {
    button.setAttribute('aria-disabled', String(sending));
  }
  if (isUnsaved()) dom.plannerSaveStatus.textContent = '';
}

const whenIdle = (action) => (event) => {
  event.preventDefault();
  if (!sending) action();
};

function showSaveProblem(message) {
  dom.plannerSaveError.textContent = message;
  dom.setVisible(dom.plannerSaveError, message !== '');
  dom.plannerSaveStatus.textContent = '';
}

const isShown = (shown) => state.planning && shown === shownCount;

// Beside the plan it is about, and as a toast once that is no longer on screen.
function reportProblem({ shown, name, problem }) {
  if (shown === shownCount) showSaveProblem(problem);
  if (state.user && !isShown(shown)) {
    toast(t('toast.problemWith', { name, problem }), { type: 'error' });
  }
}

/** What of an unsaved plan the planner itself does not hold: the name as typed and what its next save needs. */
export const saveState = () => ({
  name: dom.plannerNameInput.value,
  saved,
  newPlanId,
  unanswered,
});

/** Puts a plan on screen, with its stored version if that differs, or null for a new one. */
export function showSavedPlan(plan, stored = plan) {
  shownCount += 1;
  saved = stored;
  newPlanId = plan?.newPlanId ?? '';
  unanswered = plan?.unanswered ?? [];
  showName(plan?.name ?? '', planner.draft());
  showSaveProblem('');
}

function setSending(value) {
  sending = value;
  renderSaveControls();
}

function sendPlan(plan) {
  unanswered = [...unanswered, planContent(plan)];
  const change = { body: planBody(plan), sent: unanswered };
  if (saved) {
    savingId = saved.id;
    return changePlan(saved, change);
  }
  newPlanId ||= crypto.randomUUID();
  savingId = newPlanId;
  return addPlan(newPlanId, change);
}

function reportSaved({ shown, answer }) {
  showPlans(withPlan(state.plans, answer));
  if (isShown(shown)) dom.plannerSaveStatus.textContent = t('toast.planSaved');
  else toast(t('toast.planSaved'), { type: 'success' });
}

async function save() {
  const plan = currentPlan();
  const shown = shownCount;
  showSaveProblem('');
  setSending(true);
  // Behind the planner: closed even before the answer, it leaves the rider beside the plans.
  showTab('planned');
  if (!isSaved()) announce(NEW_PLAN_SAVING);
  const { answer, status, problem } = await sendPlan(plan);
  if (!answer) {
    reportProblem({ shown, name: plan.name, problem });
    if (shown === shownCount) detachIfGone(status);
  } else if (savingId === '') {
    // Deleted meanwhile, as detachPlan notes: the draft stays unsaved, and only the list is read anew.
    loadPlans();
  } else {
    if (state.user) reportSaved({ shown, answer });
    // Signed out meanwhile too: kept as unsaved, the plan would be stored twice.
    if (shown === shownCount) adoptSaved({ ...plan, id: answer.id, updatedAt: answer.updatedAt });
  }
  setSending(false);
}

function adoptSaved(plan) {
  saved = plan;
  unanswered = [];
  adoptName(plan.name);
  planner.onSaved();
}

// What is on screen is a plan of its own from now on, so it needs an id of its own.
function detach() {
  saved = null;
  newPlanId = '';
  unanswered = [];
}

function detachIfGone(status) {
  if (!DETACHING_STATUSES.includes(status)) return;
  detach();
  loadPlans();
}

function startSaving() {
  saving = save();
}

// The stored plan stays in the list as it is.
function saveAsNew() {
  detach();
  // This button is gone until the new plan is stored.
  dom.plannerSaveButton.focus();
  startSaving();
}

/** The stored plan is going away: what is left of it in the planner is a plan of its own. */
export function detachPlan(planId) {
  if (savingId === planId) savingId = '';
  if (!isInPlanner(planId)) return;
  detach();
  renderSaveControls();
}

// Undo brings back the plan as stored, not the changes on screen.
async function removeShownPlan() {
  const confirmed = await confirmDialog({
    title: t('confirm.deletePlanTitle'),
    message: t('confirm.deletePlanMessage', { name: saved.name }),
    confirmLabel: t('common.delete'),
  });
  // As in askToMarkDone.
  if (!confirmed || !isSaved()) return;
  const summary = planSummary(saved);
  planner.leavePlan();
  removePlans([summary]);
}

/** The ride goes where the plan was, before that is gone from its collections. @returns {Promise<boolean>} whether that is saved */
async function replaceInCollections(ride) {
  if (!state.collections.some(({ planIds }) => planIds.includes(ride.planId))) return true;
  try {
    const riddenPlans = await import('./riddenPlans.js');
    return await riddenPlans.replaceInCollections(ride);
  } catch (error) {
    console.warn(error);
    return false;
  }
}

/**
 * The ride is stored by now, so a plan that stays behind is said and not tried again. Changes made
 * since `ridden` stay on screen as a plan of their own.
 */
async function removeRiddenPlan(ridden, tourIds) {
  const isReplaced = await replaceInCollections({ planId: ridden.id, tourIds });
  const removed = isReplaced && (await deletePlan(ridden.id));
  if (removed) showPlans(withoutPlan(state.plans, ridden.id));
  else toast(t('toast.planNotRemoved'), { type: 'error' });
  if (saved?.id === ridden.id && !hasUnsavedChanges(currentPlan(), ridden)) planner.leavePlan();
  else if (removed) detachPlan(ridden.id);
  return removed;
}

const isSavedSince = ({ id, updatedAt }) =>
  state.plans.some((plan) => plan.id === id && plan.updatedAt > updatedAt);

/** A plan saved again since `ridden` is for another ride, and stays. */
async function finishRiddenPlan(ridden, tourIds) {
  await saving;
  const removed = !isSavedSince(ridden) && (await removeRiddenPlan(ridden, tourIds));
  if (!state.planning) showTab('done');
  return removed;
}

const riddenPlan = () => ({ ...currentPlan(), id: saved.id, updatedAt: saved.updatedAt });

function uploadRide() {
  const plan = riddenPlan();
  openUploadForPlan({
    planId: plan.id,
    name: plan.name,
    onUploaded: (tourIds) => finishRiddenPlan(plan, tourIds),
  });
}

const gpxFile = ({ name, route }) =>
  new File([routeToGpx({ name, points: route.points })], gpxFileName(name), {
    type: 'application/gpx+xml',
  });

async function uploadPlannedRoute(plan) {
  try {
    return { tour: await uploadGpx({ file: gpxFile(plan), fields: { name: plan.name } }) };
  } catch (error) {
    return { problem: i18n.tApi(error.message) };
  }
}

async function markDone() {
  const plan = riddenPlan();
  const shown = shownCount;
  showSaveProblem('');
  setSending(true);
  const { tour, problem } = await uploadPlannedRoute(plan);
  const removed = tour && (await finishRiddenPlan(plan, [tour.id]));
  setSending(false);
  if (!tour) {
    reportProblem({ shown, name: plan.name, problem });
    return;
  }
  if (removed) toast(t('toast.planDone'), { type: 'success' });
  await loadTours();
  await selectNewTour(tour.id);
}

// A question, no Undo: that would have to delete the new tour, and leave both if it failed.
async function askToMarkDone() {
  const confirmed = await confirmDialog({
    title: t('planner.markDoneTitle'),
    message: t('planner.markDoneMessage', { name: currentPlan().name }),
    confirmLabel: t('planner.markDone'),
  });
  // Meanwhile the recording of the ride may have taken the plan's place.
  if (confirmed && isSaved()) await markDone();
}

async function usePlan() {
  const { offerPlanAsDay } = await loadPlanAsDay();
  await offerPlanAsDay({ plan: currentPlan(), closePlanner: planner.close });
}

const downloadGpx = () => saveFile(gpxFile(currentPlan()));

/**
 * @param {{ draft: () => object, isCalculating: () => boolean, onSaved: () => void,
 *   leavePlan: () => void, close: () => void }} plannerSide `draft` is the plan on screen without its
 *   name; `leavePlan` drops it and closes the planner
 */
export function setupPlannerSave(plannerSide) {
  planner = plannerSide;
  dom.plannerSaveForm.addEventListener('submit', whenIdle(startSaving));
  dom.plannerSaveAsNewButton.addEventListener('click', whenIdle(saveAsNew));
  dom.plannerNameInput.addEventListener('input', renderSaveControls);
  dom.plannerDownloadButton.addEventListener('click', downloadGpx);
  dom.plannerUploadRideButton.addEventListener('click', whenIdle(uploadRide));
  dom.plannerMarkDoneButton.addEventListener('click', whenIdle(askToMarkDone));
  dom.planAsDayButton.addEventListener('click', whenIdle(usePlan));
  dom.deletePlanButton.addEventListener('click', whenIdle(removeShownPlan));
}
