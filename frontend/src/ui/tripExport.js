// A trip taken along: into the calendar, the satnav, on paper, or to somebody else.
import { tripToCalendar } from '../lib/calendarFile.js';
import { daySchedules } from '../lib/dayTimes.js';
import { calendarFileName, gpxFileName, tripFileName } from '../lib/files.js';
import { formatDistance } from '../lib/format.js';
import { homesOf } from '../lib/hideHome.js';
import { routePointSets } from '../lib/routes.js';
import { dayNumbers, routedDays } from '../lib/tripDays.js';
import { setCalendarSequence } from '../lib/tripChanges.js';
import { tripToFile } from '../lib/tripFile.js';
import { tripToGpx } from '../lib/tripGpx.js';
import * as i18n from './i18n.js';
import { isHidden } from './dom.js';
import { state } from './state.js';
import { exportedEntries, keepExported } from './calendarKept.js';
import { onceAtATime, pause, showProblem } from './dialogTalk.js';
import { TRIP_CHANGED, whenAnnounced } from './events.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import * as dom from './newTripDom.js';
import { clearRoadBook, printRoadBook } from './roadBook.js';
import { loadMapData } from './routes.js';
import { saveFile } from './saveFile.js';
import { homeShift } from './shareShift.js';
import { hasPoints, isKnown, loadRoutes } from './tripRouteLoading.js';
import { tripWords } from './tripSentences.js';
import { changeQuietly, routes, trip } from './tripStore.js';

const t = i18n.t;

const HOME_RADIUS_KM = 2;
// Browsers drop downloads that follow each other at once.
const BETWEEN_FILES_MS = 400;

const dayLabel = (number) => t('trip.day', { number });
const isOpen = () => !isHidden(dom.tripExportModal);

// Both stand at the end of the dialog, which on a phone is below the screen.
const bringIntoView = (element) => element.scrollIntoView({ block: 'nearest' });

function say(text) {
  dom.tripExportStatus.textContent = text;
  if (text) bringIntoView(dom.tripExportStatus);
}

function showRefusal(problem) {
  showProblem(dom.tripExportError, problem);
  if (problem) bringIntoView(dom.tripExportError);
}

const routesFor = (days, isEnough) =>
  loadRoutes(
    days.map(({ id }) => id),
    {
      isEnough,
      isWanted: isOpen,
      onProgress: (done, total) => say(t('trip.exportProgress', { done, total })),
    },
  );

const missingText = (dayIds) => {
  const numbers = dayNumbers(trip());
  const days = dayIds.map((id) => dayLabel(numbers.get(id))).join(', ');
  return dayIds.length > 0 ? t('trip.gpxMissing', { days }) : '';
};

async function exportCalendar() {
  // Without its route, a day is in the calendar as a whole day.
  if (trip().startDate) await routesFor(routedDays(trip()), isKnown);
  if (!isOpen()) return;
  const before = trip();
  const known = [...routes()].filter(([, { route }]) => isKnown(route));
  const schedules = daySchedules(before, routes());
  const made = tripToCalendar(before, {
    distances: new Map(known.map(([dayId, { route }]) => [dayId, route.distanceKm])),
    arrivals: new Map([...schedules].map(([dayId, { arrivals }]) => [dayId, arrivals])),
    dayLabel,
    distanceLabel: (km) => formatDistance(km, i18n.intlLocale()),
    stamp: new Date().toISOString(),
    previous: exportedEntries(state.openCollectionId),
  });
  say('');
  if ('refused' in made) {
    showRefusal(tripWords().refusal(made.refused));
    return;
  }
  const { calendar, entries, calendarSequence } = made;
  saveFile(new File([calendar], calendarFileName(before.name), { type: 'text/calendar' }));
  keepExported(state.openCollectionId, entries);
  changeQuietly(setCalendarSequence(before, { calendarSequence }));
}

const saveGpx = ({ name, gpx }) =>
  saveFile(new File([gpx], gpxFileName(name), { type: 'application/gpx+xml' }));

/** @param {(days: { id: string }[]) => { name: string, dayIds: string[] }[]} filesOf what goes into each file */
async function exportGpx(filesOf) {
  const days = routedDays(trip());
  const { found, problem } = await routesFor(days, hasPoints);
  if (!isOpen()) return;
  const files = filesOf(days).map(({ name, dayIds }) => ({
    name,
    ...tripToGpx(trip(), { dayIds, routes: found, dayLabel }),
  }));
  say(missingText(files.flatMap(({ missingDayIds }) => missingDayIds)));
  showRefusal(problem);
  for (const [index, file] of files.filter(({ gpx }) => gpx !== '').entries()) {
    if (index > 0) await pause(BETWEEN_FILES_MS);
    saveGpx(file);
  }
}

const inOneFile = (days) => [{ name: trip().name, dayIds: days.map(({ id }) => id) }];

function aFilePerDay(days) {
  const numbers = dayNumbers(trip());
  return days.map(({ id }) => ({
    name: `${trip().name} ${dayLabel(numbers.get(id))}`,
    dayIds: [id],
  }));
}

/** Every place a ride of this rider starts or ends at; nothing if one of them is not known. */
async function readHomes() {
  if (!(await loadMapData())) return undefined;
  return homesOf(state.tours.map((tour) => ({ id: tour.id, parts: routePointSets([tour]) })));
}

async function exportFile() {
  const hidesHome = dom.tripFileHideHome.checked;
  const homes = hidesHome ? await readHomes() : [];
  if (!homes) {
    showRefusal(t('share.homeUnknown'));
    return;
  }
  const lined = trip().days.filter(({ lineId }) => lineId);
  const { found, problem } = await routesFor(lined, hasPoints);
  if (!isOpen()) return;
  const { text, hiddenCount, missingDayIds } = tripToFile(trip(), {
    routes: found,
    include: {
      notes: dom.tripFileNotes.checked,
      contacts: dom.tripFileContacts.checked,
      prices: dom.tripFilePrices.checked,
    },
    ...(hidesHome && { hiding: { homes, radiusKm: HOME_RADIUS_KM, shift: homeShift() } }),
  });
  // Without its line it would be another day, and nobody would know.
  if (missingDayIds.length > 0) {
    say(missingText(missingDayIds));
    showRefusal(problem || t('errors.unexpected'));
    return;
  }
  say(hiddenCount > 0 ? t('trip.hiddenCount', { count: hiddenCount }) : '');
  saveFile(new File([text], tripFileName(trip().name), { type: 'application/json' }));
}

async function print() {
  await routesFor(routedDays(trip()), isKnown);
  if (!isOpen()) return;
  say('');
  printRoadBook(trip(), routes());
}

function close() {
  closeModal(dom.tripExportModal);
  clearRoadBook();
}

/** Calendar, GPX, paper and trip file. */
export function openExportDialog() {
  say('');
  showRefusal('');
  openModal(dom.tripExportModal, close);
}

function wire(button, action) {
  const run = onceAtATime(button, action);
  button.addEventListener('click', () => {
    say('');
    showRefusal('');
    run();
  });
}

export function setup() {
  // Deleted on another device meanwhile, there is nothing left to take along.
  whenAnnounced(TRIP_CHANGED, () => {
    if (isOpen() && !trip()) close();
  });
  wire(dom.exportCalendarButton, exportCalendar);
  wire(dom.exportGpxButton, () => exportGpx(inOneFile));
  wire(dom.exportGpxDaysButton, () => exportGpx(aFilePerDay));
  wire(dom.exportFileButton, exportFile);
  wire(dom.printTripButton, print);
  wireModalClose({
    modal: dom.tripExportModal,
    closeButton: dom.closeTripExportButton,
    onClose: close,
  });
}
