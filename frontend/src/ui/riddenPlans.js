// A ride takes the place of the planned route it was, in every collection that holds the plan: because
// the rider says so after an upload, chooses the ride (chooseRide.js), or uploads it for the plan.
import { undoRiddenPlan } from '../lib/collectionUndo.js';
import { MAX_COLLECTION_ITEMS } from '../lib/collectionItems.js';
import { plansOnScreen } from '../lib/collectionView.js';
import { isRefused, isRiddenIn, ridesInPlace, withRefused } from '../lib/planRides.js';
import { matchPlans } from '../lib/tourMatching.js';
import * as i18n from './i18n.js';
import { loadSaving } from './collectionData.js';
import { readList, writeList } from './deviceList.js';
import { currentOpenModal } from './modal.js';
import { NOT_THE_PLAN_KEY } from './offlineStore.js';
import { askWhichWereRidden } from './riddenQuestion.js';
import { askForLines, riddenTour } from './riddenTours.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { scheduleUndoable } from './undoableAction.js';

const t = i18n.t;

const holding = (planId) => state.collections.filter(({ planIds }) => planIds.includes(planId));

/** @param {string} planId */
export const collectionNamesOf = (planId) => holding(planId).map(({ name }) => name);

const documentOf = (entry) => entry?.queue.status().document;

/** Reads what of these collections is not held yet, and says which could not be read. @returns {Promise<string[]>} ids of the others */
async function holdAll({ heldCollection, holdCollection }, collections) {
  const outcomes = await Promise.all(
    collections.map(async ({ id, name }) => {
      const { problem } = heldCollection(id) ? {} : await holdCollection(id);
      return { id, name, problem };
    }),
  );
  if (!state.user) return [];
  const problems = outcomes.filter(({ problem }) => problem);
  // In one, as an error takes the place of the one before.
  if (problems.length > 0) {
    const texts = problems.map(({ name, problem }) => t('toast.problemWith', { name, problem }));
    toast(texts.join(' '), { type: 'error' });
  }
  return outcomes.filter(({ problem }) => !problem).map(({ id }) => id);
}

/** The routes that wait in a collection, each once, as the rider's list has them now. */
async function waitingPlans() {
  const { holdCollection } = await loadSaving();
  const collections = state.collections.filter(({ planIds }) => planIds.length > 0);
  const answers = await Promise.all(collections.map(({ id }) => holdCollection(id)));
  const answered = answers.flatMap(({ answer }) => answer?.plans ?? []);
  const plans = [...new Map(answered.map((plan) => [plan.id, plan])).values()];
  return plansOnScreen({ answered: plans, listed: state.plans, isListed: state.plansLoaded });
}

function takeBack({ changeCollection, heldCollection }, { id, before, pair }) {
  const entry = heldCollection(id);
  // Another device may have taken either out meanwhile, and then there is nothing to take back.
  if (!entry || !isRiddenIn(documentOf(entry), pair)) return;
  undoRiddenPlan(before, pair).forEach((operation) => changeCollection(id, operation));
  const { name, planIds } = documentOf(entry);
  if (planIds.includes(pair.planId)) return;
  const problem = t('collection.full', { count: MAX_COLLECTION_ITEMS });
  toast(t('toast.problemWith', { name, problem }), { type: 'error' });
}

/**
 * The plans themselves stay, as they can be ridden again.
 *
 * @param {{ planId: string, tourId: string, planName: string }[]} ridden
 * @param {{ onUndone?: () => void }} [options]
 */
export async function putInPlace(ridden, { onUndone = () => {} } = {}) {
  const saving = await loadSaving();
  const collections = [...new Set(ridden.flatMap(({ planId }) => holding(planId)))];
  const collectionIds = await holdAll(saving, collections);
  const changes = collectionIds.flatMap((id) =>
    ridden.flatMap((pair) => {
      const before = documentOf(saving.heldCollection(id));
      const isIn = before?.planIds.includes(pair.planId);
      if (!isIn || !saving.changeCollection(id, { kind: 'ridePlan', ...pair })) return [];
      return [{ id, before, pair }];
    }),
  );
  const [first, ...others] = new Set(changes.map(({ pair }) => pair.planName));
  if (first === undefined) return;
  scheduleUndoable({
    message:
      others.length === 0
        ? t('ridden.done', { name: first })
        : t('ridden.severalDone', { count: others.length + 1 }),
    commit: () => {},
    // The last one first, so that each finds the collection as it left it.
    revert: () => {
      changes.toReversed().forEach((change) => takeBack(saving, change));
      onUndone();
    },
  });
}

/**
 * For a ride that was uploaded as this plan, whose plan is deleted next: nothing to ask, and no way back.
 *
 * @param {{ planId: string, tourIds: string[] }} ride
 * @returns {Promise<boolean>} whether all of it is saved, as a deleted plan leaves no place to take
 */
export async function replaceInCollections({ planId, tourIds }) {
  const collections = holding(planId);
  const saving = await loadSaving();
  const ids = await holdAll(saving, collections);
  const saved = await Promise.all(
    ids.map((id) => {
      ridesInPlace({ planId, tourIds }).forEach((change) => saving.changeCollection(id, change));
      return saving.heldCollection(id)?.queue.flush();
    }),
  );
  return saved.filter(Boolean).length === collections.length;
}

/** Whatever the rider does in a dialog comes first. */
async function whenNoDialogIsOpen() {
  while (currentOpenModal()) {
    await new Promise((resolve) => {
      const observer = new MutationObserver(() => {
        observer.disconnect();
        resolve();
      });
      observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    });
  }
}

/** As things are now: while the rider was in another dialog, a plan or a ride may have gone. */
function questionsAbout(pairs) {
  return pairs.flatMap(({ planId, tourId }) => {
    const { name: planName } = state.plans.find(({ id }) => id === planId) ?? {};
    const tour = state.tours.find(({ id }) => id === tourId);
    const collectionNames = collectionNamesOf(planId);
    if (!planName || !tour || collectionNames.length === 0) return [];
    return [{ planId, tourId, planName, tour, collectionNames }];
  });
}

async function askAbout(tourIds) {
  const uploaded = () => state.tours.filter(({ id }) => tourIds.includes(id));
  const [plans] = await Promise.all([waitingPlans(), askForLines(uploaded())]);
  const isOpen = (pair) => !isRefused(readList(NOT_THE_PLAN_KEY))(pair);
  const pairs = matchPlans(plans, uploaded().map(riddenTour)).filter(isOpen);
  if (pairs.length === 0) return;
  await whenNoDialogIsOpen();
  const questions = questionsAbout(pairs);
  if (questions.length === 0) return;
  const { ridden, refused } = await askWhichWereRidden(questions);
  if (!state.user) return;
  writeList(NOT_THE_PLAN_KEY, withRefused(readList(NOT_THE_PLAN_KEY), refused));
  if (ridden.length > 0) await putInPlace(ridden);
}

let lastQuestion = Promise.resolve();

/**
 * Asks once, about all of them together, whether they were planned routes of the rider's collections;
 * after the question about an upload before, whose answer may have settled some of it.
 *
 * @param {string[]} tourIds of the rides that were just stored, and are in the list by now
 */
export function askAboutUploaded(tourIds) {
  const question = lastQuestion.then(() => askAbout(tourIds));
  lastQuestion = question.catch(() => {});
  return question;
}
