// A trip out of GPX files: a day for each line, or several for a long one.
import { debounce } from '../lib/debounce.js';
import { kilometresAlong } from '../lib/earthDistance.js';
import { formatDistance } from '../lib/format.js';
import { readGpx } from '../lib/gpxText.js';
import { inRidingOrder, namedTracks, nameOfFiles } from '../lib/trackFiles.js';
import { splitTrack } from '../lib/trackSplit.js';
import { tripOf } from '../lib/tripDrafts.js';
import { lineDaysFromTracks, movableDaysFromTracks } from '../lib/tripImport.js';
import * as i18n from './i18n.js';
import { createIcon, createTextSpan, isHidden, setVisible } from './dom.js';
import { onceAtATime, showProblem, whenSessionEnds } from './dialogTalk.js';
import { closeModal, openModal, wireDropzone, wireModalClose } from './modal.js';
import * as dom from './newTripDom.js';
import { createPlaceNames } from './placeNames.js';
import { makeTrip, newId, showTrip, suggestedName } from './tripMaking.js';
import { tripWords } from './tripSentences.js';

const t = i18n.t;

// While the rider still tries where to split, nothing is asked.
const NAMES_DELAY_MS = 1000;
const LONGEST_NAMES_WAIT_MS = 8000;

/** Per way to split: what the field asks for, and what it starts with. */
const LIMITS = {
  km: { label: 'trip.gpxKmPerDay', value: 250, limitOf: (atKm) => ({ atKm }) },
  hours: { label: 'trip.gpxHoursPerDay', value: 5, limitOf: (atHours) => ({ atHours }) },
};
const DAYS_FROM = { movable: movableDaysFromTracks, exact: lineDaysFromTracks };

/** @type {{ id: string, fileName: string, name: string, tracks: object[], notes: string[] }[]} */
let files = [];
/** The days as they would be made now, or why they cannot be. @type {any} */
let read = { days: [] };
const names = createPlaceNames();

const locale = () => i18n.intlLocale();
const kmOf = ({ points }) => kilometresAlong(points).at(-1);

const chosenWay = () => dom.tripGpxForm.elements.namedItem('trip-gpx-way').value;

function parted(track) {
  const limit = LIMITS[dom.tripGpxSplit.value];
  const wished = dom.tripGpxLimit.valueAsNumber;
  return limit && wished >= 1 ? splitTrack(track, limit.limitOf(wished)) : [track];
}

const daysOf = (file) => namedTracks([file]).flatMap(parted);

function createRow(file) {
  const { id, fileName, tracks } = file;
  const km = tracks.reduce((sum, track) => sum + kmOf(track), 0);
  const meta = [
    formatDistance(km, locale()),
    t('collection.days', { count: daysOf(file).length }),
  ].join(' · ');
  const text = document.createElement('span');
  text.className = 'trip-file-text';
  text.append(createTextSpan('trip-plan-name', fileName), createTextSpan('trip-plan-meta', meta));
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-ghost collection-icon-btn';
  button.dataset.testid = 'trip-file-remove';
  button.setAttribute('aria-label', t('planner.removeAria', { stop: fileName }));
  button.append(createIcon('close'));
  button.addEventListener('click', () => removeFile(id));
  const item = document.createElement('li');
  item.className = 'trip-file';
  item.dataset.testid = 'trip-file';
  item.append(text, button);
  return item;
}

function removeFile(fileId) {
  files = files.filter(({ id }) => id !== fileId);
  render();
  dom.tripGpxDropzone.focus();
}

const nameEnds = debounce(() => {
  if (!read.start) return;
  const ends = read.days.map(({ end }) => end).filter(({ kind }) => kind === 'place');
  names.want([read.start, ...ends]);
}, NAMES_DELAY_MS);

/** With the names that are known by now. */
function named({ start, days, ...others }) {
  const nameOf = (place) => ({ ...place, name: place.name || names.nameOf(place) });
  return {
    ...others,
    start: nameOf(start),
    days: days.map((day) => (day.end.kind === 'place' ? { ...day, end: nameOf(day.end) } : day)),
  };
}

function createNotice(text) {
  const item = document.createElement('li');
  item.textContent = text;
  return item;
}

function render() {
  const limit = LIMITS[dom.tripGpxSplit.value];
  setVisible(dom.tripGpxLimitField, limit !== undefined);
  if (limit) dom.tripGpxLimitLabel.textContent = t(limit.label);
  dom.tripGpxList.replaceChildren(...files.map(createRow));
  const isEmpty = files.length === 0;
  setVisible(dom.tripGpxOptions, !isEmpty);
  read = isEmpty ? { days: [] } : DAYS_FROM[chosenWay()](files.flatMap(daysOf), { newId });
  const words = tripWords();
  showProblem(dom.tripGpxError, read.refused ? words.refusal(read.refused) : '');
  const changes = (read.notices ?? []).map((notice) => words.notice(notice, read));
  const notes = files.flatMap((file) => file.notes);
  dom.tripGpxNotices.replaceChildren(...[...notes, ...changes].map(createNotice));
  if (!isEmpty) nameEnds();
}

/** What of a file does not become a part of the trip. */
function leftOut(fileName, { routesLeftOut, skippedPoints }) {
  const counts = { 'trip.gpxRoutesLeftOut': routesLeftOut, 'trip.gpxPointsLeftOut': skippedPoints };
  return Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([key, count]) => t(key, { count, file: fileName }));
}

async function readFile(file) {
  const content = readGpx(await file.text());
  if ('refused' in content) {
    const problem = tripWords().refusal(content.refused);
    return { problem: t('trip.fileProblem', { file: file.name, problem }) };
  }
  const { name, tracks } = content;
  return { id: newId(), fileName: file.name, name, tracks, notes: leftOut(file.name, content) };
}

async function addFiles(chosenFiles) {
  const answers = await Promise.all(chosenFiles.map(readFile));
  files = inRidingOrder([...files, ...answers.filter(({ problem }) => !problem)]);
  render();
  const problems = answers.flatMap(({ problem = [] }) => problem);
  if (problems.length > 0) showProblem(dom.tripGpxError, problems.join(' '));
}

function forget() {
  files = [];
  dom.tripGpxForm.reset();
  render();
  dom.tripGpxStatus.textContent = '';
}

const makeOfFiles = () => {
  const { lines, ...known } = named(read);
  const name = nameOfFiles(files) || suggestedName(known);
  return { ...tripOf(known, { id: newId(), name, newId }), lines };
};

async function create() {
  if (files.length === 0 || read.refused) return;
  showProblem(dom.tripGpxError, '');
  dom.tripGpxStatus.textContent = t('trip.creating');
  await names.settled(LONGEST_NAMES_WAIT_MS);
  const choices = [chosenWay(), dom.tripGpxSplit.value, dom.tripGpxLimit.value];
  const { id, problem = '' } = await makeTrip({
    key: JSON.stringify(['gpx', files.map((file) => file.id), choices]),
    make: makeOfFiles,
  });
  dom.tripGpxStatus.textContent = '';
  showProblem(dom.tripGpxError, problem);
  if (!id) return;
  // Closed meanwhile, it is in the list.
  const isAwaited = !isHidden(dom.tripGpxModal);
  close();
  forget();
  if (isAwaited) showTrip(id);
}

const close = () => closeModal(dom.tripGpxModal);

export function openTripFromGpx() {
  render();
  openModal(dom.tripGpxModal);
}

whenSessionEnds(forget);
const createOnce = onceAtATime(dom.createTripFromGpxButton, create);
dom.tripGpxForm.addEventListener('submit', (event) => {
  event.preventDefault();
  createOnce();
});
dom.tripGpxSplit.addEventListener('change', () => {
  dom.tripGpxLimit.value = String(LIMITS[dom.tripGpxSplit.value]?.value ?? '');
  render();
});
dom.tripGpxLimit.addEventListener('change', render);
dom.tripGpxWay.addEventListener('change', render);
wireDropzone({ zone: dom.tripGpxDropzone, input: dom.tripGpxFiles, onFiles: addFiles });
wireModalClose({ modal: dom.tripGpxModal, closeButton: dom.closeTripGpxButton, onClose: close });
