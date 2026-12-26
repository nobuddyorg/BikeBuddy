// The places of a text, looked up one after the other, for the rider to check before there is a trip.
import { askInTurn } from '../lib/askInTurn.js';
import { formatDistance } from '../lib/format.js';
import { checkedPlaces } from '../lib/itineraryCheck.js';
import { tripOf } from '../lib/tripDrafts.js';
import { dayFigures } from '../lib/tripFigures.js';
import { daysFromItinerary } from '../lib/tripImport.js';
import { createDayRoutes } from '../lib/tripRoutes.js';
import * as i18n from './i18n.js';
import { createTextSpan, setVisible } from './dom.js';
import { onceAtATime, pauseSaying, showProblem } from './dialogTalk.js';
import * as dom from './newTripDom.js';
import { lookUpPlaces } from './plannerRequests.js';
import { createPlaceCheck } from './tripTextPlace.js';
import { makeTrip, newId, suggestedName } from './tripMaking.js';
import { tripWords } from './tripSentences.js';

const t = i18n.t;

// The API looks up sixty places at once, then one every half minute.
const LOOKUP_REST_MS = 30_000;

const NOTHING = { name: '', days: [], unread: [], isShortened: false };

let itinerary = NOTHING;
/** @type {{ row: ReturnType<typeof createPlaceCheck>, index: number }[]} `index` among all names of all days */
let rows = [];
/** @type {{ element: HTMLElement, index: number }[]} what stands beside each day, once it can be reckoned */
let figures = [];
// What the search has answered so far; asked for once, also when the text is read again.
const found = new Map();
const choices = new Map();
let isLookingUp = false;
let onMade = () => {};

/** @param {(tripId: string) => void} listener */
export const whenTripIsMade = (listener) => {
  onMade = listener;
};

const allNames = () => itinerary.days.flatMap(({ places }) => places);
const checks = () => checkedPlaces(allNames(), { found, choices });

const draftOf = (places) => daysFromItinerary({ days: itinerary.days, places }, { newId });
const placesOf = (checked) => checked.map(({ place }) => place);

/** As far as the crow flies and a bit: whether a place is the wrong one shows here first. */
function renderFigures(read) {
  const { trip = undefined } = read.refused ? {} : tripOf(read, { id: '', name: '', newId });
  const known = trip ? dayFigures(trip, createDayRoutes().routesOf(trip)) : new Map();
  const locale = i18n.intlLocale();
  for (const { element, index } of figures) {
    const { distanceKm = 0 } = known.get(trip?.days[index].id) ?? {};
    const { km } = itinerary.days[index];
    element.textContent = [
      distanceKm > 0 &&
        t('trip.about', { value: formatDistance(Math.round(distanceKm / 5) * 5, locale) }),
      km > 0 && t('trip.checkWished', { distance: formatDistance(km, locale) }),
    ]
      .filter(Boolean)
      .join(' · ');
  }
}

function renderNotices(read) {
  const notices = isLookingUp || read.refused ? [] : read.notices;
  dom.tripCheckNotices.replaceChildren(
    ...notices.map((notice) => {
      const item = document.createElement('li');
      item.textContent = tripWords().notice(notice, read);
      return item;
    }),
  );
}

function render() {
  const checked = checks();
  for (const { row, index } of rows) {
    const answers = found.get(row.name) ?? [];
    row.show({ ...checked[index], others: answers.length > 1 ? answers : [] });
  }
  const read = draftOf(placesOf(checked));
  renderFigures(read);
  renderNotices(read);
}

function choose(name, choice) {
  if (choice) choices.set(name, choice);
  else choices.delete(name);
  showProblem(dom.tripCheckError, '');
  render();
}

const whatIs = ({ title, isRest, isWritten }) => {
  if (!isWritten) return t('trip.checkDayMissing');
  return title || (isRest ? t('trip.restDay', { count: 1 }) : '');
};

function createDay(day, { number, firstIndex, isGoingOn }) {
  const heading = document.createElement('h4');
  heading.className = 'trip-check-day';
  const element = createTextSpan('trip-check-figures', '');
  figures.push({ element, index: number - 1 });
  heading.append(createTextSpan('trip-check-number', t('trip.day', { number })), ' ', element);
  const list = document.createElement('ul');
  list.className = 'trip-check-places';
  day.places.forEach((name, place) => {
    // It stands at the end of the day before.
    if (place === 0 && isGoingOn) return;
    const row = createPlaceCheck({ name, onChoose: (choice) => choose(name, choice) });
    rows.push({ row, index: firstIndex + place });
    list.append(row.element);
  });
  const item = document.createElement('li');
  item.dataset.testid = 'trip-check-day';
  item.append(heading);
  const what = whatIs(day);
  if (what) item.append(createTextSpan('trip-check-title', what));
  if (list.children.length > 0) item.append(list);
  return item;
}

function renderDays() {
  rows = [];
  figures = [];
  let count = 0;
  const items = itinerary.days.map((day, index) => {
    const lastPlace = itinerary.days[index - 1]?.places.at(-1);
    const item = createDay(day, {
      number: index + 1,
      firstIndex: count,
      isGoingOn: lastPlace !== undefined && lastPlace === day.places[0],
    });
    count += day.places.length;
    return item;
  });
  dom.tripCheckList.replaceChildren(...items);
}

function renderUnread() {
  const { unread, isShortened } = itinerary;
  setVisible(dom.tripCheckUnread, unread.length > 0);
  dom.tripCheckUnreadCount.textContent = t('trip.checkUnread', { count: unread.length });
  dom.tripCheckUnreadList.replaceChildren(
    ...unread.map((line) => {
      const item = document.createElement('li');
      item.textContent = line;
      return item;
    }),
  );
  dom.tripCheckShortened.textContent = isShortened ? t('trip.textShortened') : '';
}

async function lookUp() {
  const asked = itinerary;
  const names = [...new Set(allNames())];
  const missing = names.filter((name) => !found.has(name) && !choices.has(name));
  const isWanted = () => itinerary === asked;
  const sayProgress = () => {
    const done = names.filter((name) => found.has(name) || choices.has(name)).length;
    dom.tripCheckStatus.textContent =
      done < names.length ? t('trip.checkProgress', { done, total: names.length }) : '';
  };
  isLookingUp = true;
  setVisible(dom.retryCheckButton, false);
  showProblem(dom.tripCheckError, '');
  dom.createTripFromTextButton.setAttribute('aria-disabled', 'true');
  sayProgress();
  render();
  const { problem } = await askInTurn(missing, {
    ask: (text) => lookUpPlaces({ text }),
    learn(name, { places }) {
      found.set(name, places);
      if (!isWanted()) return;
      sayProgress();
      render();
    },
    pause: pauseSaying((count) => {
      if (isWanted()) dom.tripCheckStatus.textContent = t('trip.waitSeconds', { count });
    }),
    restMs: LOOKUP_REST_MS,
    isWanted,
  });
  if (!isWanted()) return;
  isLookingUp = false;
  dom.createTripFromTextButton.removeAttribute('aria-disabled');
  dom.tripCheckStatus.textContent = '';
  showProblem(dom.tripCheckError, problem);
  setVisible(dom.retryCheckButton, problem !== '');
  render();
}

/** Shows what was read, and looks its places up. @param {import('../lib/itineraryText.js').Itinerary} read */
export function checkItinerary(read) {
  itinerary = read;
  renderDays();
  renderUnread();
  lookUp();
}

/** A place that is neither found nor left out would silently be missing in the trip. */
function sayOpen(open) {
  const [first] = open;
  const text = t('trip.checkOpen', { places: open.map(({ name }) => name).join(' · ') });
  showProblem(dom.tripCheckError, text);
  rows.find(({ row }) => row.name === first.name).row.openForAnswer();
}

async function create() {
  if (isLookingUp) return;
  const checked = checks();
  const open = checked.filter(({ state }) => state === 'missing' || state === 'waiting');
  if (open.length > 0) {
    sayOpen([...new Map(open.map((check) => [check.name, check])).values()]);
    return;
  }
  const { name, days } = itinerary;
  const places = placesOf(checked);
  showProblem(dom.tripCheckError, '');
  dom.tripCheckStatus.textContent = t('trip.creating');
  const { id, problem = '' } = await makeTrip({
    key: JSON.stringify(['text', name, days, places]),
    make: () => {
      const read = draftOf(places);
      if ('refused' in read) return read;
      return tripOf(read, { id: newId(), name: name || suggestedName(read), newId });
    },
  });
  dom.tripCheckStatus.textContent = '';
  showProblem(dom.tripCheckError, problem);
  if (id) onMade(id);
}

/** What was read and looked up. */
export function forgetCheck() {
  itinerary = NOTHING;
  rows = [];
  figures = [];
  found.clear();
  choices.clear();
  dom.tripCheckList.replaceChildren();
}

dom.createTripFromTextButton.addEventListener(
  'click',
  onceAtATime(dom.createTripFromTextButton, create),
);
dom.retryCheckButton.addEventListener('click', lookUp);
