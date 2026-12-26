// A trip out of saved plans, a day each, in the order they are tapped.
import { askInTurn } from '../lib/askInTurn.js';
import { formatDistance } from '../lib/format.js';
import { tripOf } from '../lib/tripDrafts.js';
import { daysFromPlans } from '../lib/tripImport.js';
import * as i18n from './i18n.js';
import { createTextSpan, isHidden, setVisible } from './dom.js';
import { state } from './state.js';
import { onceAtATime, pause, showProblem } from './dialogTalk.js';
import { PLANS_CHANGED, whenAnnounced } from './events.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import * as dom from './newTripDom.js';
import { loadPlans } from './planData.js';
import { fetchPlan } from './plannerRequests.js';
import { exitSelectMode } from './selectMode.js';
import { toast } from './toast.js';
import { makeTrip, newId, showTrip, suggestedName } from './tripMaking.js';
import { tripWords } from './tripSentences.js';

const t = i18n.t;

const PLAN_REST_MS = 10_000;

/** @type {string[]} the ids of the plans, a day each */
let chosen = [];
// In full, each asked for once in the version the list shows.
const read = new Map();
const keyOf = ({ id, updatedAt }) => `${id}/${updatedAt}`;

const isOpen = () => !isHidden(dom.tripPlansModal);
const chosenPlans = () => chosen.flatMap((id) => state.plans.find((plan) => plan.id === id) ?? []);

function toggle(planId) {
  chosen = chosen.includes(planId) ? chosen.filter((id) => id !== planId) : [...chosen, planId];
  showProblem(dom.tripPlansError, '');
  render();
}

function createRow({ id, name, distanceKm }) {
  const badge = createTextSpan('trip-plan-number', '');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'trip-plan';
  button.dataset.testid = 'trip-plan';
  button.dataset.planId = id;
  button.append(badge, createTextSpan('trip-plan-name', name));
  if (distanceKm !== undefined) {
    const distance = formatDistance(distanceKm, i18n.intlLocale());
    button.append(' ', createTextSpan('trip-plan-meta', distance));
  }
  button.addEventListener('click', () => toggle(id));
  const item = document.createElement('li');
  item.append(button);
  return item;
}

function render() {
  for (const button of dom.tripPlanList.querySelectorAll('button')) {
    const day = chosen.indexOf(button.dataset.planId) + 1;
    button.setAttribute('aria-pressed', String(day > 0));
    button.firstChild.textContent = day > 0 ? String(day) : '';
  }
  setVisible(dom.createTripFromPlansButton, chosen.length > 0);
}

function listPlans() {
  const { plans, plansLoaded, plansLoadFailed } = state;
  dom.tripPlanList.replaceChildren(...plans.map(createRow));
  dom.tripPlansEmpty.textContent = t(plansLoaded ? 'plans.empty' : 'plans.loading');
  setVisible(dom.tripPlansEmpty, plans.length === 0 && !plansLoadFailed);
  setVisible(dom.tripPlansHint, plans.length > 0);
  if (plansLoadFailed) showProblem(dom.tripPlansError, t('plans.loadError'));
  chosen = chosenPlans().map(({ id }) => id);
  render();
}

const readPlans = (plans) =>
  askInTurn(
    plans.filter((plan) => !read.has(keyOf(plan))),
    {
      ask: ({ id }) => fetchPlan(id),
      learn: (plan, answer) => read.set(keyOf(plan), answer),
      pause,
      restMs: PLAN_REST_MS,
      isWanted: isOpen,
    },
  );

/** What had to be changed to make a trip of the plans, once it is on screen. */
function tellNotices(notices, trip) {
  const words = tripWords();
  if (notices.length > 0) {
    toast(notices.map((notice) => words.notice(notice, trip)).join(' '), { durationMs: 10_000 });
  }
}

async function create() {
  const plans = chosenPlans();
  showProblem(dom.tripPlansError, '');
  dom.tripPlansStatus.textContent = t('trip.creating');
  let made = { trip: undefined, notices: [] };
  const { problem: readProblem } = await readPlans(plans);
  // Closed meanwhile, nothing is made of them.
  if (!isOpen()) return;
  const { id, problem = '' } = readProblem
    ? { problem: readProblem }
    : await makeTrip({
        key: JSON.stringify(['plans', plans.map(keyOf)]),
        make: () => {
          const days = daysFromPlans(
            plans.map((plan) => read.get(keyOf(plan))),
            { newId },
          );
          if ('refused' in days) return days;
          made = {
            ...tripOf(days, { id: newId(), name: suggestedName(days), newId }),
            notices: days.notices,
          };
          return made;
        },
      });
  dom.tripPlansStatus.textContent = '';
  showProblem(dom.tripPlansError, problem);
  // Closed meanwhile, it is in the list.
  if (!id || !isOpen()) return;
  close();
  chosen = [];
  if (state.selectMode) exitSelectMode();
  showTrip(id);
  tellNotices(made.notices, made.trip);
}

const close = () => closeModal(dom.tripPlansModal);

/** @param {{ planIds?: string[] }} [selected] in the order of the days */
export function openTripFromPlans({ planIds = [] } = {}) {
  chosen = planIds;
  dom.tripPlansStatus.textContent = '';
  showProblem(dom.tripPlansError, '');
  if (!state.plansLoaded) loadPlans();
  listPlans();
  openModal(dom.tripPlansModal);
}

whenAnnounced(PLANS_CHANGED, () => {
  if (isOpen()) listPlans();
});
dom.createTripFromPlansButton.addEventListener(
  'click',
  onceAtATime(dom.createTripFromPlansButton, create),
);
wireModalClose({
  modal: dom.tripPlansModal,
  closeButton: dom.closeTripPlansButton,
  onClose: close,
});
