// A new trip, in the place of the list: two questions, or one of the ways from something that is there.
import { tripOf } from '../lib/tripDrafts.js';
import { areaOf } from '../lib/placeArea.js';
import { stopPlace } from '../lib/planner.js';
import { tripFromFile } from '../lib/tripFile.js';
import { daysFromRides } from '../lib/tripRides.js';
import * as i18n from './i18n.js';
import { hideElement, setVisible, showElement } from './dom.js';
import { onceAtATime, showProblem } from './dialogTalk.js';
import * as dom from './newTripDom.js';
import { mapTaps } from './newTripMap.js';
import { createPanelFrame } from './panelFrame.js';
import { focusNew } from './places.js';
import { createPlaceField } from './placeField.js';
import { createPlaceNames } from './placeNames.js';
import { lazily, openOnTap } from './screens.js';
import { loadStyles } from './styles.js';
import { tripWords } from './tripSentences.js';
import { makeTrip, newId, showTrip, suggestedName } from './tripMaking.js';

const t = i18n.t;

// Its address, which opens nothing: a page that is loaded again shows the list.
const ADDRESS = 'new';
// A name is nice to have, and the place service may be slow.
const LONGEST_NAME_WAIT_MS = 4000;
const LOCATION_LIMIT_MS = 15_000;

const NO_FILE = { trip: undefined, lines: [] };

let search;
/** @type {{ lat: number, lon: number, name?: string } | null} */
let start = null;
// The trip of a file that does not say where it starts.
let fromFile = NO_FILE;
const names = createPlaceNames();
/** What closes the first draft; nothing before one was asked for. */
let leaveDraft = () => {};

const placeName = (place) => place.name || names.nameOf(place);

const frame = createPanelFrame({
  panel: dom.newTripPanel,
  title: dom.newTripTitle,
  onLeave() {
    leaveDraft();
    taps.stop();
    forgetAnswers();
  },
  focusRow: focusNew,
});

function question() {
  if (start) return t('trip.whereEnd');
  return t(fromFile.trip ? 'trip.fileNeedsStart' : 'trip.whereStart');
}

function render() {
  dom.newTripQuestion.textContent = question();
  setVisible(dom.newTripChosenStart, start !== null);
  if (start) {
    const name = placeName(start);
    dom.newTripStartName.textContent = name || stopPlace(start, i18n.intlLocale());
  }
  setVisible(dom.newTripSources, !start && !fromFile.trip);
  setVisible(dom.useLocationButton, !start && 'geolocation' in navigator);
  taps.draw(start);
}

function forgetAnswers() {
  start = null;
  fromFile = NO_FILE;
  search.clear();
  dom.newTripStatus.textContent = '';
  showProblem(dom.newTripError, '');
}

/** What was made is shown, unless the rider has gone on to something else meanwhile. */
async function create(wish) {
  showProblem(dom.newTripError, '');
  dom.newTripStatus.textContent = t('trip.creating');
  const { id, problem = '' } = await makeTrip(wish);
  dom.newTripStatus.textContent = '';
  if (frame.shownId() !== ADDRESS) return;
  showProblem(dom.newTripError, problem);
  if (id) showTrip(id);
}

function createFromFile(place) {
  const { trip, lines } = fromFile;
  const id = newId();
  return create({
    key: JSON.stringify(['file', trip.name, trip.days[0].id, place]),
    make: () => ({ trip: { ...trip, id, ...(place && { start: place }) }, lines }),
  });
}

async function createToEnd(end) {
  dom.newTripStatus.textContent = t('trip.creating');
  await names.settled(LONGEST_NAME_WAIT_MS);
  if (!start) {
    dom.newTripStatus.textContent = '';
    return;
  }
  const places = [start, end].map(({ lat, lon, ...place }) => ({
    name: placeName({ lat, lon, ...place }),
    lat,
    lon,
    ...areaOf(place),
  }));
  const makeOfPlaces = () => {
    const read = daysFromRides([{ title: '', places }], { newId });
    return tripOf(read, { id: newId(), name: suggestedName(read), newId });
  };
  await create({ key: JSON.stringify(['places', places]), make: makeOfPlaces });
}

/** The answer to the question on screen. @param {{ lat: number, lon: number, name?: string }} place */
const take = onceAtATime(dom.newTripPanel, async (place) => {
  if (fromFile.trip) {
    await names.settled(LONGEST_NAME_WAIT_MS);
    const { lat, lon } = place;
    if (fromFile.trip) await createFromFile({ name: placeName(place), lat, lon });
    return;
  }
  if (start) {
    await createToEnd(place);
    return;
  }
  start = place;
  showProblem(dom.newTripError, '');
  render();
  search.clear();
});

/** A place the map may not show yet. @param {{ lat: number, lon: number, name?: string }} place */
function takeAndShow(place) {
  if (!start) taps.show(place);
  take(place);
}

function takeFromMap({ lat, lon }) {
  const place = { lat, lon };
  names.want([start, place].filter((one) => one && !one.name));
  names.settled(LONGEST_NAME_WAIT_MS).then(() => {
    if (start === place) render();
  });
  take(place);
}

const taps = mapTaps({
  onTap: takeFromMap,
  onMoved(place) {
    start = null;
    takeFromMap(place);
  },
});

function changeStart() {
  start = null;
  render();
  search.input.focus();
}

const currentPosition = () =>
  new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: LOCATION_LIMIT_MS });
  });

async function startHere() {
  showProblem(dom.newTripError, '');
  try {
    const { coords } = await currentPosition();
    if (start || frame.shownId() !== ADDRESS) return;
    // Not looked up: the rider's position is nobody's business until there is a trip.
    takeAndShow({ name: t('trip.myLocation'), lat: coords.latitude, lon: coords.longitude });
  } catch {
    // Refused, or not known: either way the rider is asked for the place.
    showProblem(dom.newTripError, t('trip.locationFailed'));
  }
}

async function readTripFile() {
  const [file] = dom.tripFileInput.files;
  dom.tripFileInput.value = ''; // lets the same file be chosen again
  if (!file) return;
  const read = tripFromFile(await file.text(), { newId });
  if ('refused' in read) {
    showProblem(dom.newTripError, tripWords().refusal(read.refused));
    return;
  }
  fromFile = read;
  if (!read.needsStart) {
    await createFromFile();
    fromFile = NO_FILE;
    return;
  }
  render();
  search.input.focus();
}

const loadFirstDraft = lazily(
  async () => (await Promise.all([import('./firstDraft.js'), loadStyles('draft')]))[0],
);
const loadFromPlans = lazily(() => import('./tripFromPlans.js'));
const loadFromGpx = lazily(() => import('./tripFromGpx.js'));
const loadFromText = lazily(() => import('./tripFromText.js'));

function backFromDraft() {
  if (frame.shownId() !== ADDRESS) return;
  showElement(dom.newTripQuestions);
  listenToMap();
  render();
  dom.newTripDraftButton.focus();
}

const openDraft = () =>
  openOnTap({
    name: 'firstDraft',
    load: loadFirstDraft,
    open({ openFirstDraft, leaveFirstDraft }) {
      leaveDraft = leaveFirstDraft;
      taps.stop();
      hideElement(dom.newTripQuestions);
      openFirstDraft({ onLeft: backFromDraft });
    },
  });
const openFromPlans = () =>
  openOnTap({
    name: 'tripFromPlans',
    load: loadFromPlans,
    open: ({ openTripFromPlans }) => openTripFromPlans(),
  });
const openFromGpx = () =>
  openOnTap({
    name: 'tripFromGpx',
    load: loadFromGpx,
    open: ({ openTripFromGpx }) => openTripFromGpx(),
  });
const openFromText = () =>
  openOnTap({
    name: 'tripFromText',
    load: loadFromText,
    open: ({ openTripFromText }) => openTripFromText(),
  });

const listenToMap = () => taps.start(() => frame.shownId() === ADDRESS && start === null);

export function openNewTrip() {
  frame.show(ADDRESS);
  showElement(dom.newTripQuestions);
  listenToMap();
  render();
}

export function setup() {
  search = createPlaceField({
    container: dom.newTripSearch,
    label: t('planner.searchLabel'),
    noneKey: 'planner.searchNone',
    onPick: takeAndShow,
  });
  dom.closeNewTripButton.addEventListener('click', frame.close);
  dom.changeNewTripStartButton.addEventListener('click', changeStart);
  dom.useLocationButton.addEventListener('click', onceAtATime(dom.useLocationButton, startHere));
  dom.newTripDraftButton.addEventListener('click', openDraft);
  dom.newTripPlansButton.addEventListener('click', openFromPlans);
  dom.newTripGpxButton.addEventListener('click', openFromGpx);
  dom.newTripTextButton.addEventListener('click', openFromText);
  dom.newTripFileButton.addEventListener('click', () => dom.tripFileInput.click());
  dom.tripFileInput.addEventListener('change', readTripFile);
}
