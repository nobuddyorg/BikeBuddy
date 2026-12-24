import { gpxFileName } from '../lib/files.js';
import { routeToGpx } from '../lib/planner.js';
import {
  hasUnsavedChanges,
  planBody,
  planContent,
  planName,
  planSummary,
  suggestPlanName,
  withoutPlan,
  withPlan,
} from '../lib/plans.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { state } from './state.js';
import { confirmDialog } from './confirm.js';
import { toast } from './toast.js';
import { loadPlans, showPlans } from './planData.js';
import { announce, NEW_PLAN_SAVING } from './events.js';
import { makeRoomForPlan, removePlans } from './planRemoval.js';
import { createPlan, fetchPlan, updatePlan, deletePlan } from './plannerRequests.js';
import { openUploadForPlan, uploadGpx } from './uploadModal.js';
import { loadTours } from './sidebar.js';
import { showTab } from './sidebarTabs.js';
import { selectNewTour } from './tourPanel.js';

const t = i18n.t;

const CONFLICT = 409;
// Changed or deleted on another device: what is on screen is now a plan of its own.
const DETACHING_STATUSES = [404, CONFLICT];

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

function suggestedName() {
  const { key, params } = suggestPlanName(planner.draft());
  return t(key, params);
}

const currentPlan = () => ({
  ...planner.draft(),
  name: planName({ typed: dom.plannerNameInput.value, suggested: suggestedName() }),
});

export const isSaved = () => saved !== null;
export const isUnsaved = () => hasUnsavedChanges(currentPlan(), saved);

/** Asks first if there are changes to lose. */
export async function mayDropPlan() {
  if (!isUnsaved()) return true;
  return confirmDialog({
    title: t('planner.discardTitle'),
    message: t('planner.discardMessage'),
    confirmLabel: t('planner.discard'),
  });
}

export function renderSaveControls() {
  const { stops, route } = planner.draft();
  dom.setVisible(dom.plannerSaveForm, stops.length >= 2);
  dom.plannerNameInput.placeholder = suggestedName();
  dom.plannerSaveButton.disabled = planner.isCalculating();
  dom.plannerDownloadButton.disabled = route === null;
  dom.setVisible(dom.newPlanButton, stops.length > 0 || isSaved());
  dom.setVisible(dom.plannerSavedActions, isSaved());
  dom.plannerMarkDoneButton.disabled = route === null;
  // `disabled` would take the focus off the button just pressed; whenIdle ignores it instead.
  for (const button of [
    dom.plannerSaveButton,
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
  dom.plannerNameInput.value = plan?.name ?? '';
  showSaveProblem('');
}

function setSending(value) {
  sending = value;
  renderSaveControls();
}

async function changePlan({ id, updatedAt }, { body, sent }) {
  const change = await updatePlan(id, { plan: body, updatedAt });
  if (change.status !== CONFLICT) return change;
  // The newer version may be the rider's own, from a save whose answer got lost.
  const { answer: stored, ...failure } = await fetchPlan(id);
  if (!stored) return failure;
  if (!sent.includes(planContent(stored))) return change;
  return updatePlan(id, { plan: body, updatedAt: stored.updatedAt });
}

async function addPlan(id, change) {
  await makeRoomForPlan();
  const creation = await createPlan({ ...change.body, id });
  if (creation.status !== CONFLICT) return creation;
  // An earlier try has stored it, and its answer got lost. Only as created is it that try's.
  const { answer: stored, ...failure } = await fetchPlan(id);
  return stored ? changePlan({ id, updatedAt: stored.createdAt }, change) : failure;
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
  // The name stays as stored, even when a stop changes later.
  if (dom.plannerNameInput.value.trim() === '') dom.plannerNameInput.value = plan.name;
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

/** The stored plan is going away: what is left of it in the planner is a plan of its own. */
export function detachPlan(planId) {
  if (savingId === planId) savingId = '';
  if (![saved?.id, newPlanId].includes(planId)) return;
  detach();
  renderSaveControls();
}

// Undo brings back the plan as stored, not the changes on screen.
async function removeShownPlan() {
  if (!(await mayDropPlan())) return;
  const summary = planSummary(saved);
  planner.leavePlan();
  removePlans([summary]);
}

/**
 * The ride is stored by now, so a plan that stays behind is said and not tried again. Changes made
 * since `ridden` stay on screen as a plan of their own.
 */
async function removeRiddenPlan(ridden) {
  const removed = await deletePlan(ridden.id);
  if (removed) showPlans(withoutPlan(state.plans, ridden.id));
  else toast(t('toast.planNotRemoved'), { type: 'error' });
  if (saved?.id === ridden.id && !hasUnsavedChanges(currentPlan(), ridden)) planner.leavePlan();
  else if (removed) detachPlan(ridden.id);
  return removed;
}

const isSavedSince = ({ id, updatedAt }) =>
  state.plans.some((plan) => plan.id === id && plan.updatedAt > updatedAt);

/** A plan saved again since `ridden` is for another ride, and stays. */
async function finishRiddenPlan(ridden) {
  await saving;
  const removed = !isSavedSince(ridden) && (await removeRiddenPlan(ridden));
  if (!state.planning) showTab('done');
  return removed;
}

const riddenPlan = () => ({ ...currentPlan(), id: saved.id, updatedAt: saved.updatedAt });

function uploadRide() {
  const plan = riddenPlan();
  openUploadForPlan({
    planId: plan.id,
    name: plan.name,
    onUploaded: () => finishRiddenPlan(plan),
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
  const removed = tour && (await finishRiddenPlan(plan));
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

function downloadGpx() {
  const file = gpxFile(currentPlan());
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * @param {{ draft: () => object, isCalculating: () => boolean, onSaved: () => void,
 *   leavePlan: () => void }} plannerSide `draft` is the plan on screen without its name; `leavePlan`
 *   drops it and closes the planner
 */
export function setupPlannerSave(plannerSide) {
  planner = plannerSide;
  const startSaving = () => {
    saving = save();
  };
  dom.plannerSaveForm.addEventListener('submit', whenIdle(startSaving));
  dom.plannerNameInput.addEventListener('input', renderSaveControls);
  dom.plannerDownloadButton.addEventListener('click', downloadGpx);
  dom.plannerUploadRideButton.addEventListener('click', whenIdle(uploadRide));
  dom.plannerMarkDoneButton.addEventListener('click', whenIdle(askToMarkDone));
  dom.deletePlanButton.addEventListener('click', whenIdle(removeShownPlan));
}
