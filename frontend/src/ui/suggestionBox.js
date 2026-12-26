// "Was that a trip?": one line above the collections for rides that may have been one, asked once per visit.
import { newCollection } from '../lib/collections.js';
import { hasConditions } from '../lib/collectionRule.js';
import { mayHaveBeenTrip, suggestTrips } from '../lib/tripSuggestion.js';
import { formatTripDates } from '../lib/tripSummaries.js';
import { yearWords } from '../lib/yearWords.js';
import { addCollection } from './collectionCreation.js';
import * as dom from './collectionDom.js';
import { showSummary } from './collectionSummaries.js';
import { readList, writeList } from './deviceList.js';
import { setVisible } from './dom.js';
import { announce, TRIP_WANTED } from './events.js';
import * as i18n from './i18n.js';
import { localToday } from './localToday.js';
import { offline } from './offlineState.js';
import { NOT_A_TRIP_KEY } from './offlineStore.js';
import { focusPlace } from './places.js';
import { askForLines } from './riddenTours.js';
import { state } from './state.js';
import { toast } from './toast.js';

// The oldest fall off, and may be asked about again.
const MAX_REFUSED = 1000;

let isAnswered = false;
/** What is shown, and the collection that it becomes: sent again with the same id, it is stored once. */
let offered = { tourIds: [], collection: undefined };
let isMaking = false;

/** That a ride is in one by a rule, such as all of a year, says nothing about a trip. */
const takenRides = () =>
  [...state.trips, ...state.collections.filter(({ rule }) => !hasConditions(rule))].flatMap(
    ({ tourIds }) => tourIds,
  );

const known = () => ({
  tours: state.tours,
  taken: takenRides(),
  refused: readList(NOT_A_TRIP_KEY),
  today: localToday(),
});

const isAsking = () =>
  !isAnswered && state.collectionsLoaded && !state.collectionsLoadFailed && !offline.since();

/** Called on each drawing of the page. */
export async function renderSuggestion() {
  // A phone has no lines yet, and they are many: only for a trip of late.
  if (isAsking() && mayHaveBeenTrip(known())) await askForLines(state.tours);
  const [suggestion] = isAsking() ? suggestTrips(known()) : [];
  setVisible(dom.tripSuggestion, suggestion !== undefined);
  if (!suggestion) return;
  const locale = i18n.intlLocale();
  const { tourIds } = suggestion;
  dom.tripSuggestionText.textContent = yearWords({ t: i18n.t, locale }).suggestion(suggestion);
  if (tourIds.join() === offered.tourIds.join()) return;
  const name = formatTripDates(suggestion, locale);
  offered = { tourIds, collection: newCollection({ id: crypto.randomUUID(), name, tourIds }) };
}

async function make() {
  if (isMaking) return;
  const { collection } = offered;
  // Ignored rather than `disabled`, which would take the focus off the button.
  isMaking = true;
  dom.collectSuggestionButton.setAttribute('aria-disabled', 'true');
  const { answer, problem } = await addCollection(collection);
  isMaking = false;
  dom.collectSuggestionButton.setAttribute('aria-disabled', 'false');
  if (!state.user) return;
  if (!answer) {
    toast(problem, { type: 'error' });
    return;
  }
  isAnswered = true;
  const { id, kind, name, tourIds, planIds } = collection;
  const { updatedAt } = answer;
  showSummary({ id, kind, name, tourCount: tourIds.length, tourIds, planIds, updatedAt });
  setVisible(dom.tripSuggestion, false);
  // Unless the rider has gone on meanwhile.
  if (state.place !== 'collections' || state.openCollectionId) return;
  state.openCollectionId = id;
  announce(TRIP_WANTED);
}

function refuse() {
  writeList(NOT_A_TRIP_KEY, [...readList(NOT_A_TRIP_KEY), ...offered.tourIds].slice(-MAX_REFUSED));
  isAnswered = true;
  setVisible(dom.tripSuggestion, false);
  focusPlace();
}

dom.collectSuggestionButton.addEventListener('click', make);
dom.refuseSuggestionButton.addEventListener('click', refuse);
