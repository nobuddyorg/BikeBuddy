// What a first draft is to be: from where to where, over which places, and how it is divided. A tap on
// the map answers the first question that is open.
import { MAX_DRAFT_DAYS, MAX_DRAFT_WISHES } from '../lib/firstDraft.js';
import { stopPlace } from '../lib/planner.js';
import { createDraftPlace } from './draftPlace.js';
import * as dom from './helperDom.js';
import * as i18n from './i18n.js';
import { isHidden, setVisible } from './dom.js';
import { onceAtATime } from './dialogTalk.js';
import { mapTaps } from './newTripMap.js';
import { createPlaceNames } from './placeNames.js';
import { drawStops, showPoints } from './plannerMap.js';
import { askPhone } from './position.js';

const t = i18n.t;

const HOURS_A_DAY = [2, 3, 4, 5, 6, 7, 8, 9, 10];
const USUAL_HOURS = 5;
const DAY_COUNTS = Array.from({ length: MAX_DRAFT_DAYS }, (_, index) => index + 1);
const USUAL_DAYS = 7;
// A name is nice to have, and the place service may be slow.
const LONGEST_NAME_WAIT_MS = 4000;

/** @typedef {{ lat: number, lon: number, name?: string }} Chosen */
/** @typedef {'start' | 'wishes' | 'end'} Question in the order of the ride */

const nothingChosen = () => ({ start: [], wishes: [], end: [] });

/** @type {Record<Question, Chosen[]>} */
let chosen = nothingChosen();
let isAdding = false;
let isListening = false;
const names = createPlaceNames();
let onChanged = () => {};
let onProblem = () => {};

const isRoundTrip = () => dom.firstDraftRoundTrip.checked;
const isOpen = {
  start: () => chosen.start.length === 0,
  wishes: () => isAdding || (isRoundTrip() && chosen.wishes.length === 0),
  end: () => !isRoundTrip() && chosen.end.length === 0,
};
/** @returns {Question | undefined} what a tap on the map answers */
const tappedQuestion = () =>
  /** @type {Question[]} */ (['start', 'wishes', 'end']).find((question) => isOpen[question]());

const nameOf = (place) => place.name || names.nameOf(place);
const shownName = (place) =>
  stopPlace({ ...place, name: nameOf(place) || undefined }, i18n.intlLocale());

/** Everything on the map, each with the question it answers. */
const drawnPlaces = () =>
  /** @type {Question[]} */ (
    isRoundTrip() ? ['start', 'wishes'] : ['start', 'wishes', 'end']
  ).flatMap((question) => chosen[question].map((place, index) => ({ question, index, place })));

const PIN_LABELS = {
  start: () => ({ key: 'planner.start', params: {} }),
  wishes: (index) => ({ key: 'planner.via', params: { number: index + 2 } }),
  end: () => ({ key: 'planner.destination', params: {} }),
};

function drawPins() {
  const places = drawnPlaces();
  drawStops({
    stops: places.map(({ question, index, place }) => ({
      stop: place,
      label: PIN_LABELS[question](index),
    })),
    selectedIndex: 0,
    onMoved(moved, position) {
      const { question, index } = places[moved];
      change(question, chosen[question].with(index, position));
    },
  });
}

function render() {
  const tapped = tappedQuestion();
  for (const [question, field] of Object.entries(fields)) {
    field.show({
      names: chosen[question].map(shownName),
      isOpen: isOpen[question](),
      isTapped: question === tapped,
    });
  }
  setVisible(dom.draftUseLocationButton, isOpen.start() && 'geolocation' in navigator);
  setVisible(dom.firstDraftEndBox, !isRoundTrip());
  setVisible(dom.draftAddPlaceButton, !isOpen.wishes() && chosen.wishes.length < MAX_DRAFT_WISHES);
  if (isListening) drawPins();
}

function change(question, places) {
  chosen = { ...chosen, [question]: places };
  const unnamed = drawnPlaces().flatMap(({ place }) => (place.name ? [] : [place]));
  if (unnamed.length > 0) {
    names.want(unnamed);
    names.settled(LONGEST_NAME_WAIT_MS).then(render);
  }
  render();
  onChanged();
}

function add(question, place) {
  if (question === 'wishes') isAdding = false;
  change(question, [...chosen[question], place]);
}

/** Where the focus goes once a question is answered: on with the places, else to what was chosen. */
function focusAfter(question) {
  if (question === 'wishes' && !isHidden(dom.draftAddPlaceButton)) dom.draftAddPlaceButton.focus();
  else fields[question].focusChosen();
}

const createField = (question, { list, search }) =>
  createDraftPlace({
    list,
    search,
    testId: `draft-${question === 'wishes' ? 'wish' : question}`,
    onPick(place) {
      fields[question].clear();
      add(question, place);
      showPoints(drawnPlaces().map(({ place: { lat, lon } }) => [lat, lon]));
      focusAfter(question);
    },
    onRemove(index) {
      change(question, chosen[question].toSpliced(index, 1));
      if (isOpen[question]()) fields[question].focusSearch();
      else dom.draftAddPlaceButton.focus();
    },
  });

const fields = {
  start: createField('start', { list: dom.firstDraftStart, search: dom.firstDraftStartSearch }),
  wishes: createField('wishes', { list: dom.firstDraftWishes, search: dom.firstDraftWishesSearch }),
  end: createField('end', { list: dom.firstDraftEnd, search: dom.firstDraftEndSearch }),
};

const taps = mapTaps({
  onTap(place) {
    const question = isListening && tappedQuestion();
    if (question) add(question, place);
  },
  // Every pin is drawn here, not by mapTaps.
  onMoved: () => {},
});

async function startHere() {
  try {
    const { coords } = await askPhone();
    if (!isOpen.start()) return;
    const place = { lat: coords.latitude, lon: coords.longitude };
    // Not looked up, as in a new trip: the rider's position is nobody's business until there is a trip.
    add('start', { name: t('trip.myLocation'), ...place });
    showPoints([[place.lat, place.lon]]);
    focusAfter('start');
  } catch {
    onProblem(t('trip.locationFailed'));
  }
}

function fillChoices(select, { numbers, usual }) {
  const format = new Intl.NumberFormat(i18n.intlLocale());
  select.replaceChildren(
    ...numbers.map(
      (number) =>
        new Option(format.format(number), String(number), number === usual, number === usual),
    ),
  );
}

const divisionOf = () => {
  const { value } = dom.firstDraftDivision.querySelector(':checked[name]');
  return value === 'days'
    ? { days: Number(dom.firstDraftDayCount.value) }
    : { hoursPerDay: Number(dom.firstDraftHours.value) };
};

/** The first question without an answer that a draft needs. @returns {{ question: Question, text: string } | undefined} */
function missing() {
  if (isOpen.start()) return { question: 'start', text: t('trip.whereStart') };
  if (isOpen.end()) return { question: 'end', text: t('trip.noEnd') };
  if (isRoundTrip() && chosen.wishes.length === 0)
    return { question: 'wishes', text: t('draft.wishesHint', { count: MAX_DRAFT_WISHES }) };
  return undefined;
}

export const draftForm = {
  missing,

  /** @param {Question} question */
  focus(question) {
    if (isOpen[question]()) fields[question].focusSearch();
    else if (question === 'wishes') dom.draftAddPlaceButton.focus();
    else fields[question].focusChosen();
  },

  /** What the rider wants, once nothing is missing and the names had their time to come. */
  async answers() {
    await names.settled(LONGEST_NAME_WAIT_MS);
    const places = drawnPlaces().map(({ place }) => ({ ...place, name: nameOf(place) }));
    return {
      isRoundTrip: isRoundTrip(),
      places: isRoundTrip() ? [...places, places[0]] : places,
      division: divisionOf(),
    };
  },

  /** The map belongs to the questions. */
  listen() {
    isListening = true;
    taps.start(() => isListening && tappedQuestion() !== undefined);
    render();
  },

  stopListening() {
    isListening = false;
    taps.stop();
  },

  forget() {
    chosen = nothingChosen();
    isAdding = false;
    dom.firstDraftRoundTrip.checked = false;
    Object.values(fields).forEach(({ clear }) => clear());
  },

  /** @param {{ onChange: () => void, onTrouble: (problem: string) => void }} listeners */
  setup({ onChange, onTrouble }) {
    onChanged = onChange;
    onProblem = onTrouble;
    fillChoices(dom.firstDraftHours, { numbers: HOURS_A_DAY, usual: USUAL_HOURS });
    fillChoices(dom.firstDraftDayCount, { numbers: DAY_COUNTS, usual: USUAL_DAYS });
    dom.firstDraftWishesHint.textContent = t('draft.wishesHint', { count: MAX_DRAFT_WISHES });
    dom.draftUseLocationButton.addEventListener(
      'click',
      onceAtATime(dom.draftUseLocationButton, startHere),
    );
    dom.firstDraftRoundTrip.addEventListener('change', () => {
      render();
      onChanged();
    });
    dom.draftAddPlaceButton.addEventListener('click', () => {
      isAdding = true;
      render();
      fields.wishes.focusSearch();
    });
    dom.firstDraftDivision.addEventListener('change', ({ target }) => {
      // Who chooses a number means it.
      if (target instanceof HTMLSelectElement) {
        target.parentElement.querySelector('input').checked = true;
      }
      onChanged();
    });
  },
};
