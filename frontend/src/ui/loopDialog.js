// "Suggest a loop": up to three rides from the hotel and back, for a day of rest.
import { shapeIndexes } from '../lib/lineShape.js';
import {
  goodLoops,
  hoursToTry,
  LOOP_HOURS,
  loopWishes,
  reachMinutes,
  takeLoop,
} from '../lib/loopSuggestion.js';
import { routePointSets } from '../lib/routes.js';
import { scaledLines } from '../lib/shareLayout.js';
import { inheritedSettings } from '../lib/tripDays.js';
import { endPlace } from '../lib/tripNames.js';
import { createDrawing, createTextSpan } from './dom.js';
import * as dom from './helperDom.js';
import * as i18n from './i18n.js';
import { requestReach, requestRoute } from './mapServices.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { loadMapData } from './routes.js';
import { state } from './state.js';
import { applyWithUndo } from './tripNotice.js';
import { selectInTrip } from './tripSelection.js';
import { helperWords } from './tripSentences.js';
import { trip } from './tripStore.js';

const t = i18n.t;

/** @typedef {import('../lib/loopSuggestion.js').Loop} Loop */
/** @typedef {import('../lib/saveQueue.js').Outcome} Outcome */

/** What its lines are drawn on; how large it is shown is a matter of style. */
const PICTURE = { x: 0, y: 0, width: 200, height: 200 };
const PICTURE_POINTS = 200;
const HOTEL_RADIUS = 11;
const USUAL_HOURS = 3;
const NOT_THERE = 400;

/**
 * What the open dialog is about. `answers` are kept until it closes, so that no service is asked for the
 * same thing twice.
 *
 * @type {{ dayId: string, hotel: { lat: number, lon: number }, tried: number[], answers: Map<string, Outcome> } | undefined}
 */
let rest;
/** The search at work; another one, another length or closing the dialog ends it. */
let running;

const chosenHours = () => Number(new FormData(dom.loopForm).get('loop-hours'));

function endSearch() {
  running = undefined;
  dom.findLoopsButton.removeAttribute('aria-disabled');
  dom.loopStatus.textContent = '';
  dom.loopList.replaceChildren();
}

function close() {
  endSearch();
  rest = undefined;
  closeModal(dom.loopModal);
}

/** An outage is asked again with the next tap, a place without a road is not. @param {string} key @param {() => Promise<Outcome>} ask */
async function askOnce(key, ask) {
  const { answers } = rest;
  const outcome = answers.get(key) ?? (await ask());
  if (outcome.answer || outcome.status === NOT_THERE) answers.set(key, outcome);
  return outcome;
}

/** @param {number} hours @param {{ isWanted: () => boolean }} waiting @returns {Promise<{ loops: Loop[], problem: string }>} */
async function findLoops(hours, waiting) {
  const { hotel } = rest;
  const ridesLoading = loadMapData();
  const reach = await askOnce(`${hours}`, () =>
    requestReach({ at: hotel, minutes: reachMinutes(hours) }, waiting),
  );
  const outcomes = [reach];
  const routes = [];
  for (const wish of loopWishes(reach.answer?.ring ?? [], hotel)) {
    if (!waiting.isWanted()) break;
    // As the day will be planned: takeLoop leaves it no roads of its own.
    const { avoidTolls, avoidFerries } = inheritedSettings(trip(), rest.dayId);
    const settings = { motorwayKm: 0, curvy: false, roundTrip: false, avoidTolls, avoidFerries };
    const outcome = await askOnce(`${hours} ${wish.bearing}`, () =>
      requestRoute({ stops: wish.stops, ...settings }, waiting),
    );
    outcomes.push(outcome);
    if (outcome.answer) routes.push({ ...wish, route: outcome.answer });
  }
  // What the rider knows is worth a word, but no reason to go without a loop.
  await ridesLoading;
  const outage = outcomes.find(({ answer, status }) => !answer && status !== NOT_THERE);
  return {
    loops: goodLoops(routes, { hours, ridden: routePointSets(state.tours) }),
    problem: outage?.problem ?? '',
  };
}

/** North up, with the hotel as a dot: the words beside it say the rest. @param {[number, number][]} points */
function createLoopPicture(points) {
  const outline = shapeIndexes(points, PICTURE_POINTS).map((index) => points[index]);
  const [{ parts }] = scaledLines({ lines: [{ parts: [outline] }], map: PICTURE });
  const [line] = parts;
  const picture = createDrawing('svg', {
    viewBox: `0 0 ${PICTURE.width} ${PICTURE.height}`,
    class: 'loop-picture',
    'aria-hidden': 'true',
  });
  picture.append(
    createDrawing('polyline', {
      points: line.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '),
    }),
    createDrawing('circle', { cx: line[0].x, cy: line[0].y, r: HOTEL_RADIUS }),
  );
  return picture;
}

/** @param {Loop} loop */
function take({ stops }) {
  const { dayId } = rest;
  const operation = takeLoop(trip(), { dayId, stops, newId: () => crypto.randomUUID() });
  close();
  if (applyWithUndo(operation, { label: t('trip.did.loop') })) selectInTrip({ dayId });
}

/** @param {Loop} loop */
function createLoop(loop) {
  const { bearing, route } = loop;
  const words = helperWords();
  const direction = createTextSpan('loop-direction', words.loopDirection(bearing));
  direction.id = `loop-to-${bearing}`;
  const figures = { distanceKm: route.distanceKm, seconds: route.durationSeconds };
  const text = document.createElement('div');
  text.className = 'loop-text';
  text.append(
    direction,
    createTextSpan('loop-figures', words.loopFigures(figures)),
    createTextSpan('loop-notes', words.loopNotes(loop)),
  );
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-secondary';
  button.textContent = t('loop.take');
  button.setAttribute('aria-describedby', direction.id);
  button.addEventListener('click', () => take(loop));
  const row = document.createElement('li');
  row.className = 'loop';
  row.dataset.testid = 'loop';
  row.append(createLoopPicture(route.points), text, button);
  return row;
}

function noLoopText() {
  const hours = hoursToTry(rest.tried);
  return hours === undefined ? t('loop.noneAtAll') : t('loop.none', { hours });
}

async function search() {
  if (running) return;
  endSearch();
  const own = {};
  running = own;
  const isWanted = () => running === own;
  const hours = chosenHours();
  dom.findLoopsButton.setAttribute('aria-disabled', 'true');
  dom.loopStatus.textContent = t('loop.searching');
  const { loops, problem } = await findLoops(hours, { isWanted });
  if (!isWanted()) return;
  endSearch();
  if (loops.length === 0 && !problem) rest.tried.push(hours);
  dom.loopList.replaceChildren(...loops.map(createLoop));
  if (loops.length > 0) dom.loopStatus.textContent = t('loop.found', { count: loops.length });
  else dom.loopStatus.textContent = problem || noLoopText();
}

function createHours(hours) {
  const choice = document.createElement('input');
  Object.assign(choice, { type: 'radio', name: 'loop-hours', value: String(hours) });
  choice.defaultChecked = hours === USUAL_HOURS;
  const label = document.createElement('label');
  label.append(choice, createTextSpan('', t('trip.hours', { hours })));
  return label;
}

/** @param {{ dayId: string }} day of rest at a hotel */
export function openLoopDialog({ dayId }) {
  const { end } = trip().days.find(({ id }) => id === dayId);
  const { name, lat, lon } = endPlace(trip(), end);
  rest = { dayId, hotel: { lat, lon }, tried: [], answers: new Map() };
  dom.loopTitle.textContent = t('loop.title', { place: name || t('stay.unnamed') });
  dom.loopHours.replaceChildren(...LOOP_HOURS.map(createHours));
  openModal(dom.loopModal, close);
}

export function setup() {
  wireModalClose({ modal: dom.loopModal, closeButton: dom.closeLoopButton, onClose: close });
  dom.loopHours.addEventListener('change', endSearch);
  dom.loopForm.addEventListener('submit', (event) => {
    event.preventDefault();
    search();
  });
}
