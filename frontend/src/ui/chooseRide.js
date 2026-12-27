// "Ridden: choose the ride" of a planned route in an open collection.
import { isRefused, ridesToChoose } from '../lib/planRides.js';
import { createSearch } from '../lib/search.js';
import { ridesOfPlan } from '../lib/tourMatching.js';
import { DEFAULT_SORT } from '../lib/tours.js';
import * as i18n from './i18n.js';
import { collectionTitle } from './collectionDom.js';
import { focusRide } from './collectionRides.js';
import { heldCollection, viewOf } from './collectionSaving.js';
import { readList } from './deviceList.js';
import { setVisible } from './dom.js';
import { localToday } from './localToday.js';
import { closeModal, currentOpenModal, openModal, wireModalClose } from './modal.js';
import { NOT_THE_PLAN_KEY } from './offlineStore.js';
import * as dom from './riddenDom.js';
import { collectionNamesOf, putInPlace } from './riddenPlans.js';
import { askForLines, riddenTour } from './riddenTours.js';
import { state } from './state.js';
import { loadStyles } from './styles.js';

const t = i18n.t;

// The open collection has asked for the lines already; without them all rides stand in one list.
const LINES_WAIT_MS = 2000;
const waitedLongEnough = () => new Promise((resolve) => setTimeout(resolve, LINES_WAIT_MS));

const NO_HITS = { done: 0, planned: 0, collections: 0 };

const close = () => closeModal(dom.chooseRideModal);

// What the dialog is about; each letter typed draws its lists again.
let shown = { plan: { id: '', name: '' }, collectionId: '', fittingIds: [], find: () => ({}) };

async function take({ plan, tour, collectionId }) {
  const focusRow = (id) => {
    if (state.openCollectionId === collectionId && !focusRide(id)) collectionTitle.focus();
  };
  close();
  await putInPlace([{ planId: plan.id, tourId: tour.id, planName: plan.name }], {
    onUndone: () => focusRow(plan.id),
  });
  // The row of the plan is gone.
  focusRow(tour.id);
}

function createChoice(choice) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-secondary ridden-choice';
  button.dataset.testid = 'choose-ride-choice';
  button.append(dom.createRowText(choice.tour));
  button.addEventListener('click', () => take(choice));
  return button;
}

function fittingIds(plan) {
  const isNo = isRefused(readList(NOT_THE_PLAN_KEY));
  return ridesOfPlan(plan, state.tours.map(riddenTour)).filter(
    (tourId) => !isNo({ planId: plan.id, tourId }),
  );
}

/** Those the search finds, or all of them. @param {string} word */
function ridesFor(word) {
  const { isAsked, done } = shown.find({
    word,
    filters: [],
    today: localToday(),
    most: NO_HITS,
  });
  return isAsked ? state.tours.filter(({ id }) => done.ids.includes(id)) : state.tours;
}

function renderRides() {
  const word = dom.chooseRideSearchInput.value;
  const tours = ridesFor(word);
  const { fitting, others } = ridesToChoose({ tours, fittingIds: shown.fittingIds });
  const choicesOf = (rides) => rides.map((tour) => createChoice({ ...shown, tour }));
  const none = () =>
    state.tours.length > 0 ? t('search.nothing', { word: word.trim() }) : t('stats.noRides');
  dom.chooseRideNone.textContent = tours.length === 0 ? none() : '';
  setVisible(dom.chooseRideNone, tours.length === 0);
  setVisible(dom.chooseRideFitting, fitting.length > 0);
  dom.fillList(dom.chooseRideFittingList, choicesOf(fitting));
  setVisible(dom.chooseRideOthers, others.length > 0);
  dom.fillList(dom.chooseRideOthersList, choicesOf(others));
}

function render({ plan, collectionId }) {
  const { tours } = state;
  const account = { tours, plans: [], collections: [] };
  shown = {
    plan,
    collectionId,
    fittingIds: fittingIds(plan),
    find: createSearch({ ...account, sort: DEFAULT_SORT, locale: i18n.intlLocale() }),
  };
  const isChoice = tours.length > 0;
  dom.chooseRideTitle.textContent = t('ridden.which', { name: plan.name });
  setVisible(dom.chooseRideText, isChoice);
  dom.fillList(dom.chooseRideCollections, isChoice ? collectionNamesOf(plan.id) : []);
  dom.chooseRideSearchInput.value = '';
  setVisible(dom.chooseRideSearchInput, isChoice);
  renderRides();
}

/**
 * Lets the rider choose the ride that a planned route was. It takes the plan's place in every collection
 * that holds it, and gets the focus in the open one.
 *
 * @param {{ collectionId: string, planId: string }} row of the open collection
 */
export async function chooseRide({ collectionId, planId }) {
  await Promise.all([
    loadStyles('ridden'),
    Promise.race([askForLines(state.tours), waitedLongEnough()]),
  ]);
  const entry = heldCollection(collectionId);
  // Closed, or something else opened meanwhile.
  if (!entry || state.openCollectionId !== collectionId || currentOpenModal()) return;
  const plan = viewOf(entry).items.find(({ id }) => id === planId)?.plan;
  if (!plan) return;
  render({ plan, collectionId });
  openModal(dom.chooseRideModal, close);
  dom.chooseRideModal.querySelector('.modal-body').scrollTop = 0;
}

dom.chooseRideSearchInput.addEventListener('input', renderRides);
wireModalClose({
  modal: dom.chooseRideModal,
  closeButton: dom.closeChooseRideButton,
  onClose: close,
});
