import { hasUnsavedChanges, planBody, planContent, planSummary, withPlan } from '../lib/plans.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { collectPlanButton } from './collectionDom.js';
import { state } from './state.js';
import { confirmDialog } from './confirm.js';
import { saveFile } from './saveFile.js';
import { toast } from './toast.js';
import { loadPlans, showPlans } from './planData.js';
import { announce, NEW_PLAN_SAVING } from './events.js';
import { wirePanelMenu } from './panelMenu.js';
import { removePlans } from './planRemoval.js';
import { addPlan, changePlan, CONFLICT } from './planStoring.js';
import { adoptName, currentName, followStops, renderSuggestion, showName } from './plannerName.js';
import {
  askWhetherRidden,
  isSavedSince,
  planGpx,
  replacePlan,
  uploadPlannedRoute,
} from './planAsRide.js';
import { openRiddenPlan, openRideOfPlan } from './newRide.js';
import { openUploadForPlan } from './uploadModal.js';
import { lazily } from './screens.js';
import { showTab } from './sidebarTabs.js';

const t = i18n.t;

// Changed or deleted on another device: what is on screen is now a plan of its own.
const DETACHING_STATUSES = [404, CONFLICT];

// As long as an Undo.
const UNSAVED_NOTICE_MS = 6000;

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
let withdrawUnsavedNotice = () => {};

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

/** Only while there is something to save. */
function showSaveButton(isNeeded) {
  const hadFocus = document.activeElement === dom.plannerSaveButton;
  dom.setVisible(dom.plannerSaveButton, isNeeded);
  if (hadFocus && !isNeeded) dom.plannerTitle.focus({ preventScroll: true });
}

/** Only what can be done with the plan as it is now. */
function renderMenu({ hasRoute, hasPlan }) {
  const entries = [
    [dom.newPlanButton, hasPlan],
    [dom.plannerSaveAsNewButton, isSaved() && !planner.isCalculating()],
    [dom.plannerDownloadButton, hasRoute],
    [dom.plannerUploadRideButton, isSaved()],
    [dom.plannerMarkDoneButton, isSaved() && hasRoute],
    [collectPlanButton, isSaved()],
    [dom.planAsDayButton, isSaved()],
    [dom.deletePlanButton, isSaved()],
  ];
  for (const [button, isUsable] of entries) dom.setVisible(button, isUsable);
  dom.setVisible(dom.plannerMenu, hasPlan);
}

/** For a plan just closed: only a stored one has a row that says so. @param {() => void} goOn opens it again */
export function tellIfUnsaved(goOn) {
  if (sending || isSaved() || !isUnsaved()) return;
  withdrawUnsavedNotice = toast(t('toast.planUnsaved'), {
    durationMs: UNSAVED_NOTICE_MS,
    action: { label: t('planner.resume'), onClick: goOn },
  });
}

export function renderSaveControls() {
  if (state.planning) withdrawUnsavedNotice();
  const draft = planner.draft();
  const { stops, route } = draft;
  // A name changed behind a save would leave the plan unsaved once that is answered.
  if (!sending && isUnsaved()) followStops(draft);
  renderTitle();
  dom.setVisible(dom.plannerSaveForm, stops.length >= 2);
  renderSuggestion(draft);
  dom.plannerSaveButton.disabled = planner.isCalculating();
  showSaveButton(sending || isUnsaved());
  renderMenu({ hasRoute: route !== null, hasPlan: stops.length > 0 || isSaved() });
  // Heard by collectionList.js, which this module cannot import.
  collectPlanButton.dataset.planId = saved?.id ?? '';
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
  withdrawUnsavedNotice();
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
  // As in askToMarkDone.
  if (!(await mayDropPlan()) || !isSaved()) return;
  const summary = planSummary(saved);
  planner.leavePlan();
  removePlans([summary]);
}

/** Changes made since `ridden` stay on screen as a plan of their own. */
async function removeRiddenPlan(ridden, tourIds) {
  const removed = await replacePlan(ridden, { tourIds });
  if (saved?.id === ridden.id && !hasUnsavedChanges(currentPlan(), ridden)) planner.leaveForRide();
  else if (removed) detachPlan(ridden.id);
  return removed;
}

/** A plan saved again since `ridden` is for another ride, and stays. */
async function finishRiddenPlan(ridden, tourIds) {
  await saving;
  const removed = !isSavedSince(ridden) && (await removeRiddenPlan(ridden, tourIds));
  // Another tab would end a selection of plans.
  if (!state.planning && !state.selectMode) showTab('done');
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

async function markDone() {
  const plan = riddenPlan();
  const shown = shownCount;
  showSaveProblem('');
  setSending(true);
  const { tour, problem } = await uploadPlannedRoute(plan);
  const isAwaited = state.planning;
  const removed = tour && (await finishRiddenPlan(plan, [tour.id]));
  setSending(false);
  if (!tour) {
    reportProblem({ shown, name: plan.name, problem });
    return;
  }
  if (removed) toast(t('toast.planDone'), { type: 'success' });
  if (isAwaited) await openRideOfPlan(tour.id);
  else await openRiddenPlan(tour.id);
}

async function askToMarkDone() {
  const confirmed = await askWhetherRidden(currentPlan());
  // Meanwhile the recording of the ride may have taken the plan's place.
  if (confirmed && isSaved()) await markDone();
}

async function usePlan() {
  const { offerPlanAsDay } = await loadPlanAsDay();
  await offerPlanAsDay({
    plan: currentPlan(),
    isShown: () => state.planning,
    close: planner.close,
  });
}

const downloadGpx = () => saveFile(planGpx(currentPlan()));

/**
 * @param {{ draft: () => object, isCalculating: () => boolean, onSaved: () => void,
 *   leavePlan: () => void, leaveForRide: () => void, close: () => void }} plannerSide `draft` is the plan
 *   on screen without its name; `leavePlan` drops it and closes the planner, `leaveForRide` too, but for
 *   the ride that takes its place
 */
export function setupPlannerSave(plannerSide) {
  planner = plannerSide;
  wirePanelMenu({
    trigger: dom.plannerMenuButton,
    menu: dom.plannerMenuList,
    container: dom.plannerMenu,
  });
  dom.plannerSaveForm.addEventListener('submit', whenIdle(startSaving));
  dom.plannerSaveAsNewButton.addEventListener('click', whenIdle(saveAsNew));
  dom.plannerNameInput.addEventListener('input', renderSaveControls);
  dom.plannerDownloadButton.addEventListener('click', downloadGpx);
  dom.plannerUploadRideButton.addEventListener('click', whenIdle(uploadRide));
  dom.plannerMarkDoneButton.addEventListener('click', whenIdle(askToMarkDone));
  dom.planAsDayButton.addEventListener('click', whenIdle(usePlan));
  dom.deletePlanButton.addEventListener('click', whenIdle(removeShownPlan));
}
