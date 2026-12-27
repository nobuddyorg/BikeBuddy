// "First draft": one route, cut into days, before anything is saved. It stands in the place of the
// questions of a new trip, with the map beside it.
import { daysFromRides } from '../lib/tripRides.js';
import {
  draftOf,
  draftRequest,
  MAX_DRAFT_DAYS,
  ridesOfDraft,
  withTown,
} from '../lib/firstDraft.js';
import { tripOf } from '../lib/tripDrafts.js';
import * as dom from './helperDom.js';
import * as i18n from './i18n.js';
import { onceAtATime, showProblem } from './dialogTalk.js';
import { hideElement, isHidden, setVisible, showElement } from './dom.js';
import { clearDraftDays, drawDraft, showWholeDraft } from './firstDraftDays.js';
import { draftForm } from './firstDraftForm.js';
import { lookUpTown, requestRoute } from './mapServices.js';
import { pushLayer, releaseLayer } from './router.js';
import { makeTrip, newId, showTrip, suggestedName } from './tripMaking.js';
import { helperWords } from './tripSentences.js';

const t = i18n.t;

// The API: no road leads there, or the wish cannot be one.
const NOT_POSSIBLE = 400;
// Once more would only take time from a service that is down.
const MOST_FAILURES = 2;

const NO_ROUTE = { key: '', route: undefined };

let afterLeaving = () => {};
/** Which wish is worked on: whatever belongs to another one comes too late. */
let current = {};
/** For the same places in other days no route is asked for again. */
let known = NO_ROUTE;
/** The town of each cut that was looked up, by the place of the cut. */
const towns = new Map();
/** @type {import('../lib/firstDraft.js').Draft} */
let draft;
let naming = Promise.resolve();
let whatSolvesIt = () => {};

// On a phone the button before them can be the last thing on the screen.
const bringIntoView = (element) => element.scrollIntoView({ block: 'nearest' });

function sayProblem(problem, solve) {
  showProblem(dom.firstDraftProblem, problem);
  setVisible(dom.solveDraftButton, solve !== undefined);
  whatSolvesIt = solve ?? (() => {});
  if (problem) bringIntoView(solve ? dom.solveDraftButton : dom.firstDraftProblem);
}

function stopAsking() {
  current = {};
  dom.firstDraftStatus.textContent = '';
  dom.showDraftButton.removeAttribute('aria-disabled');
}

function startAnew() {
  stopAsking();
  sayProblem('');
}

const render = () => drawDraft(draft);

/** Answers a place with its town in a list, empty where there is none or nobody knows. */
function townFinder(isWanted) {
  let failures = 0;
  return async (place) => {
    const key = `${place.lat},${place.lon}`;
    if (!towns.has(key) && failures < MOST_FAILURES) {
      const { answer } = await lookUpTown(place, { isWanted });
      if (answer) towns.set(key, answer.places);
      failures = answer ? 0 : failures + 1;
    }
    return towns.get(key) ?? [];
  };
}

/** One town after the other, while the draft is there to be read. */
async function nameNights(isWanted) {
  const { nights } = draft;
  dom.firstDraftTowns.textContent = nights.length > 0 ? t('draft.naming') : '';
  const findTown = townFinder(isWanted);
  for (const [index, { place }] of nights.entries()) {
    const [town] = await findTown(place);
    if (!isWanted()) return;
    if (town) draft = withTown(draft, { index, town });
    render();
  }
  const isNamed = draft.nights.every(({ place }) => place.name);
  dom.firstDraftTowns.textContent = isNamed ? '' : t('draft.namesMissing');
}

function closeResult() {
  releaseLayer(closeResult);
  stopAsking();
  clearDraftDays();
  hideElement(dom.firstDraftResult);
  showElement(dom.firstDraftForm);
  if (isHidden(dom.firstDraft)) return;
  draftForm.listen();
  dom.showDraftButton.focus();
}

function openResult(isWanted) {
  const { route, nights } = draft;
  draftForm.stopListening();
  hideElement(dom.firstDraftForm);
  showElement(dom.firstDraftResult);
  pushLayer(closeResult);
  dom.firstDraftSummary.textContent = helperWords().draftSummary({
    days: nights.length + 1,
    distanceKm: route.distanceKm,
    seconds: route.durationSeconds,
  });
  setVisible(dom.firstDraftFerry, route.hasFerry);
  setVisible(dom.firstDraftNights, nights.length > 0);
  showProblem(dom.firstDraftError, '');
  render();
  showWholeDraft(draft);
  dom.firstDraftSummary.focus();
  naming = nameNights(isWanted);
}

/** @returns {Promise<import('../lib/askInTurn.js').Outcome>} */
async function routeFor(wish, waiting) {
  const key = JSON.stringify(wish);
  if (known.key === key) return { answer: known.route };
  const outcome = await requestRoute(wish, waiting);
  if (outcome.answer) known = { key, route: outcome.answer };
  return outcome;
}

const PROBLEMS = {
  noRoad: () => sayProblem(t('draft.noRoad'), changeTheWay),
  tooFar: ({ km }) => sayProblem(helperWords().draftTooFar(km), changeTheWay),
  tooLong: ({ days }) =>
    sayProblem(t('draft.tooLong', { count: days, most: MAX_DRAFT_DAYS }), () =>
      dom.firstDraftHours.focus(),
    ),
};
const changeTheWay = () => draftForm.focus(dom.firstDraftRoundTrip.checked ? 'wishes' : 'end');

async function show() {
  const missing = draftForm.missing();
  if (missing) {
    sayProblem(missing.text, () => draftForm.focus(missing.question));
    return;
  }
  // Pressed again while it calculates, it goes on with that.
  if (dom.showDraftButton.hasAttribute('aria-disabled')) return;
  startAnew();
  const mine = current;
  const isWanted = () => current === mine;
  dom.showDraftButton.setAttribute('aria-disabled', 'true');
  dom.firstDraftStatus.textContent = t('draft.calculating');
  bringIntoView(dom.firstDraftStatus);
  const way = await draftForm.answers();
  if (!isWanted()) return;
  const read = await draftFor(way, { isWanted });
  if (!isWanted()) return;
  dom.firstDraftStatus.textContent = '';
  dom.showDraftButton.removeAttribute('aria-disabled');
  if ('problem' in read) sayProblem(read.problem);
  else if ('refused' in read) PROBLEMS[read.refused](read);
  else {
    draft = read.draft;
    openResult(isWanted);
  }
}

/** The way in days, or why there are none. */
async function draftFor(way, waiting) {
  const asked = draftRequest(way);
  if ('refused' in asked) return asked;
  const { answer, status, problem } = await routeFor(asked.wish, waiting);
  if (answer) return draftOf(answer, way);
  return status === NOT_POSSIBLE ? { refused: 'noRoad' } : { problem };
}

async function create() {
  const mine = current;
  const isWanted = () => current === mine;
  showProblem(dom.firstDraftError, '');
  await naming;
  if (!isWanted()) return;
  const rides = ridesOfDraft(draft);
  dom.firstDraftTowns.textContent = t('trip.creating');
  const { id, problem = '' } = await makeTrip({
    key: JSON.stringify(['draft', rides]),
    make() {
      const read = daysFromRides(rides, { newId });
      if ('refused' in read) return read;
      return tripOf(read, { id: newId(), name: suggestedName(read), newId });
    },
  });
  // Left meanwhile, it is among the others.
  if (!isWanted()) return;
  dom.firstDraftTowns.textContent = '';
  showProblem(dom.firstDraftError, problem);
  if (id) showTrip(id);
}

function close() {
  hideElement(dom.firstDraft);
  if (!isHidden(dom.firstDraftResult)) closeResult();
  startAnew();
  draftForm.stopListening();
  releaseLayer(close);
  afterLeaving();
}

/** @param {{ onLeft: () => void }} opener `onLeft` has the map and the questions again, after Back and after a trip was made */
export function openFirstDraft({ onLeft }) {
  afterLeaving = onLeft;
  showElement(dom.firstDraft);
  pushLayer(close);
  draftForm.listen();
  dom.firstDraftTitle.focus();
}

/** For the panel of the new trip that closes: the next one starts with nothing. */
export function leaveFirstDraft() {
  if (!isHidden(dom.firstDraft)) close();
  draftForm.forget();
  known = NO_ROUTE;
  towns.clear();
}

export function setup() {
  draftForm.setup({ onChange: startAnew, onTrouble: sayProblem });
  dom.showDraftButton.addEventListener('click', show);
  dom.solveDraftButton.addEventListener('click', () => whatSolvesIt());
  dom.changeDraftButton.addEventListener('click', closeResult);
  dom.createDraftButton.addEventListener('click', onceAtATime(dom.createDraftButton, create));
}
