// "Places on the way": one kind of place around one spot of a day, asked for with a tap.
import { lineOfRoute, placeOnLine } from '../lib/dayLine.js';
import { pointAtKm } from '../lib/daySchedule.js';
import { formatDistance } from '../lib/format.js';
import { fuelEnds } from '../lib/fuelRange.js';
import { phoneLink } from '../lib/navigationLinks.js';
import { isToSleepAt, nearestPlaces, NEARBY_KINDS } from '../lib/nearbyPlaces.js';
import { placeFrom } from '../lib/placeArea.js';
import { insertStop } from '../lib/tripChanges.js';
import { dayNumbers } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import * as dom from './helperDom.js';
import { createTextSpan, isHidden, setVisible } from './dom.js';
import { TRIP_CHANGED, whenAnnounced } from './events.js';
import { clearFound, showFound } from './foundPins.js';
import { lookUpNearby } from './mapServices.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { focusNight, sleepOnTheWay } from './stayMoves.js';
import { createGroup, createParagraph } from './tripElements.js';
import { applyWithUndo } from './tripNotice.js';
import { hasPoints, loadRoutes } from './tripRouteLoading.js';
import { selectInTrip } from './tripSelection.js';
import { helperWords } from './tripSentences.js';
import { routes, trip } from './tripStore.js';
import { sayRefusal } from './tripTalk.js';

const t = i18n.t;

const NOT_AVAILABLE = 503;

/** @typedef {import('../lib/tripDays.js').Position} Position */
/** @typedef {import('../lib/nearbyPlaces.js').FoundPlace} FoundPlace */
/** @typedef {import('../lib/nearbyPlaces.js').Asked} Asked */

/** What the dialog is about: `place` and `leg` count only for a day without a route. */
let about = { dayId: '', leg: 0, stops: '' };
/** The search the rider waits for. */
let pending = { wish: '' };

const NOTHING_PENDING = { wish: '' };

const dayOf = (dayId) => trip()?.days.find(({ id }) => id === dayId);
const routeOf = (dayId) => routes().get(dayId)?.route;
const stopsOf = ({ stops }) => JSON.stringify(stops.map(({ id }) => id));

function clearAnswer() {
  pending = NOTHING_PENDING;
  clearFound();
  dom.nearbyList.replaceChildren();
  dom.nearbyStatus.textContent = '';
}

function close() {
  clearAnswer();
  closeModal(dom.nearbyModal);
}

function showKm() {
  const km = Number(dom.nearbyKm.value);
  const distance = formatDistance(km, i18n.intlLocale());
  const text = t('nearby.after', { distance });
  dom.nearbyKmValue.textContent = text;
  dom.nearbyKm.setAttribute('aria-valuetext', text);
  const route = routeOf(about.dayId);
  if (!hasPoints(route)) return;
  const [lat, lon] = pointAtKm(route, km);
  showFound([{ lat, lon }]);
}

/** Puts the place where the list was asked for; a station is there to fill up at. @param {FoundPlace} place */
function add(place) {
  const { dayId } = about;
  const { kind, lat, lon, stopIndex } = place;
  const stop = {
    id: crypto.randomUUID(),
    ...placeFrom({ name: helperWords().nearbyName(place), lat, lon }),
    ...(kind === 'fuel' && { filledUp: /** @type {const} */ (true) }),
  };
  const operation = insertStop(trip(), { dayId, stop, index: stopIndex });
  if ('refused' in operation) {
    sayRefusal(operation.refused);
    return;
  }
  // First, so that the focus is on the page when what opened the dialog goes with the change.
  close();
  applyWithUndo(operation, { label: t('trip.did.stopAdded') });
  selectInTrip({ dayId, stopId: stop.id });
}

/** Sleeps there. @param {FoundPlace} place */
async function endDayAt(place) {
  const { dayId } = about;
  const name = helperWords().nearbyName(place);
  // It stays open for another choice if it was not done.
  if (!(await sleepOnTheWay({ dayId, leg: place.stopIndex, place: { ...place, name } }))) return;
  close();
  focusNight(dayId);
}

function createLink({ href, text }) {
  const link = document.createElement('a');
  link.className = 'nearby-link';
  link.href = href;
  link.textContent = text;
  return link;
}

/** To the page of a stranger, and it says whose. @param {string} website */
function createSiteLink(website) {
  const link = createLink({ href: website, text: new URL(website).hostname });
  link.target = '_blank';
  link.rel = 'noopener noreferrer nofollow';
  return link;
}

/** @param {FoundPlace} place @param {{ look: string, testId: string, text: string, act: (place: FoundPlace) => void }} action */
function createButton(place, { look, testId, text, act }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `btn ${look}`;
  button.dataset.testid = testId;
  button.append(text, createTextSpan('visually-hidden', `: ${helperWords().nearbyName(place)}`));
  button.addEventListener('click', () => act(place));
  return button;
}

const createSleepButton = (place) =>
  createButton(place, {
    look: 'btn-primary',
    testId: 'nearby-sleep',
    text: t('trip.sleepHere'),
    act: endDayAt,
  });

const createAddButton = (place) =>
  createButton(place, {
    look: 'btn-secondary',
    testId: 'nearby-add',
    text: t('nearby.add'),
    act: add,
  });

const createFact = (text) => createParagraph({ className: 'nearby-fact', text });

/** @param {FoundPlace} place */
function createPlace(place) {
  const { detail, hours, phone, website } = place;
  const row = document.createElement('li');
  row.className = 'nearby-place';
  row.dataset.testid = 'nearby-place';
  const name = createParagraph({ className: 'nearby-name', text: helperWords().nearbyName(place) });
  row.append(
    name,
    ...(detail ? [createFact(detail)] : []),
    createFact(helperWords().nearbyAway(place)),
    ...(hours ? [createFact(t('nearby.hours', { hours }))] : []),
    createGroup({ className: 'nearby-actions' }, [
      ...(isToSleepAt(place) ? [createSleepButton(place)] : []),
      createAddButton(place),
      ...(phone ? [createLink({ href: phoneLink(phone), text: phone })] : []),
      ...(website ? [createSiteLink(website)] : []),
    ]),
  );
  return row;
}

/** @param {ReturnType<typeof nearestPlaces>} found */
function foundText({ places: { length: count }, isMore }) {
  if (count === 0 && isMore) return t('nearby.isCut');
  if (count === 0) return t(dom.nearbyKind.value === 'pass' ? 'nearby.noPass' : 'nearby.none');
  return [t('nearby.found', { count }), isMore && t('nearby.isCut')].filter(Boolean).join('. ');
}

/** @param {ReturnType<typeof nearestPlaces>} found */
function showPlaces(found) {
  dom.nearbyStatus.textContent = foundText(found);
  dom.nearbyList.replaceChildren(...found.places.map(createPlace));
  showFound(
    found.places.map((place) => ({ ...place, name: helperWords().nearbyName(place) })),
    dom.nearbyList.children,
  );
  if (found.places.length > 0) dom.nearbyStatus.scrollIntoView({ block: 'start' });
}

/**
 * The spot on the day's exact line, which is only there once the day was opened.
 *
 * @param {() => boolean} isWanted @returns {Promise<{ asked?: Asked, problem?: string }>}
 */
async function readSpot(isWanted) {
  const { dayId, leg, place } = about;
  if (!routeOf(dayId)) return { asked: { at: place, leg } };
  const { found, problem } = await loadRoutes([dayId], {
    isEnough: hasPoints,
    isWanted,
    onProgress() {},
  });
  const route = found.get(dayId);
  if (!route) return { problem: problem || t('errors.unexpected') };
  const km = Number(dom.nearbyKm.value);
  const [lat, lon] = pointAtKm(route, km);
  const line = lineOfRoute(route);
  const before = line.stopKms.filter((stopKm) => stopKm <= km).length;
  return { asked: { at: { lat, lon }, leg: before, way: { line, km } } };
}

/** @param {{ status?: number, problem?: string }} outcome */
const failureText = ({ status, problem }) =>
  status === NOT_AVAILABLE ? t('nearby.unavailable') : problem;

async function search() {
  const kind = dom.nearbyKind.value;
  const wish = JSON.stringify([about.dayId, kind, dom.nearbyKm.value]);
  // A second tap asks for nothing new.
  if (pending.wish === wish) return;
  clearAnswer();
  const asking = { wish };
  pending = asking;
  const isWanted = () => pending === asking;
  dom.nearbyStatus.textContent = t('nearby.searching');
  const { asked, problem } = await readSpot(isWanted);
  if (!isWanted()) return;
  const outcome = asked ? await lookUpNearby({ kind, at: asked.at }, { isWanted }) : { problem };
  if (!isWanted()) return;
  pending = NOTHING_PENDING;
  if (outcome.answer) showPlaces(nearestPlaces(outcome.answer, asked));
  else dom.nearbyStatus.textContent = failureText(outcome);
}

/** Where on the day the rider most likely means. */
function kmAsked({ dayId, place, kind }) {
  const route = routeOf(dayId);
  if (place) return placeOnLine(lineOfRoute(route), place).km;
  const end = kind === 'fuel' && fuelEnds(trip(), routes()).get(dayId);
  return end ? end.askKm : route.distanceKm / 2;
}

/**
 * From the menu of a day without `place`: the rider says where on its line. From the line with `place`.
 * From where the range of the tank ends with `kind: 'fuel'`, and then it searches a little before that,
 * at once.
 *
 * @param {{ dayId: string, place?: Position, leg?: number,
 *   kind?: import('../lib/nearbyPlaces.js').NearbyKind }} asked `leg` counts the stops before `place`
 */
export function openPlacesOnTheWay({ dayId, place, leg = 0, kind }) {
  const day = dayOf(dayId);
  const route = routeOf(dayId);
  if (!day || !(route || place)) return;
  clearAnswer();
  about = { dayId, place, leg, stops: stopsOf(day) };
  dom.nearbyKind.value = kind ?? NEARBY_KINDS[0];
  setVisible(dom.nearbyWhere, route !== undefined);
  if (route) {
    dom.nearbyWhereLabel.textContent = t('nearby.where', { number: dayNumbers(trip()).get(dayId) });
    dom.nearbyKm.max = String(Math.floor(route.distanceKm));
    dom.nearbyKm.value = String(Math.round(kmAsked({ dayId, place, kind })));
    showKm();
  }
  openModal(dom.nearbyModal, close);
  if (kind) search();
}

/** The places found are places among these stops. */
function closeWithTheDay() {
  if (isHidden(dom.nearbyModal)) return;
  const day = dayOf(about.dayId);
  if (!day || stopsOf(day) !== about.stops) close();
}

export function setup() {
  dom.nearbyKind.replaceChildren(
    ...NEARBY_KINDS.map((kind) => new Option(t(`nearby.${kind}`), kind)),
  );
  dom.nearbyForm.addEventListener('submit', (event) => {
    event.preventDefault();
    search();
  });
  dom.nearbyKind.addEventListener('change', clearAnswer);
  dom.nearbyKm.addEventListener('input', () => {
    clearAnswer();
    showKm();
  });
  wireModalClose({ modal: dom.nearbyModal, closeButton: dom.closeNearbyButton, onClose: close });
  whenAnnounced(TRIP_CHANGED, closeWithTheDay);
}
