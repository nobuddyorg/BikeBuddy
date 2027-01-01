// The dialog that makes a picture to share of one tour or of a collection.
import { formatDateRange } from '../lib/format.js';
import { collectionTotals } from '../lib/collections.js';
import { routePointSets } from '../lib/routes.js';
import { figuresOfTrip, visibleFigures, wholeFigures } from '../lib/shareFigures.js';
import { homesFor, linesBehind, linesWithoutHome, wholeLines } from '../lib/shareLines.js';
import { formatTripDates } from '../lib/tripSummaries.js';
import * as i18n from './i18n.js';
import { setVisible } from './dom.js';
import * as dom from './collectionDom.js';
import { state } from './state.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { loadMapData } from './routes.js';
import { chosen, figureTexts, resetChoices, syncChoices } from './shareChoices.js';
import { shareLayout } from '../lib/shareLayout.js';
import { homeShift } from './shareShift.js';
import {
  canShareFiles,
  drawSharePicture,
  handOverFile,
  loadPhoto,
  loadTitleFont,
  measureWith,
  pictureFile,
} from './sharePicture.js';
import { mapBehind } from './shareTiles.js';
import { loadStyles } from './styles.js';

/** @typedef {{ tourId: string, imageId: string, url: string, thumbUrl: string }} Picture */
/**
 * @typedef {{
 *   tour: import('../lib/collections.js').Tour, number: number, colour: string, dashed: boolean,
 *   isPlanned?: boolean,
 * }} Ride `isPlanned` for a route that nobody has ridden yet, with its line and its length as a tour
 */

const t = i18n.t;

// A quick one is not announced.
const PREPARING_AFTER_MS = 500;
const MOST_NAMES = 3;
const NOTHING_LEFT = 'share.nothingLeft';
const NO_CONTENT = { title: '', rides: [], photos: [], planned: undefined };

let content = NO_CONTENT;
// Every tour's line, and with it every home, read once for each opening and each "Try again".
let tracks = Promise.resolve();
let loadedPhoto = { url: '', image: Promise.resolve() };
// Counts what was asked for, so that an earlier picture never replaces a later one.
let requests = 0;
// The file of the picture as chosen now; null while there is none to share.
let file = Promise.resolve(null);

const trackOf = (tour) => ({ id: tour.id, parts: routePointSets([tour]) });

/** The lines themselves are read from the rider's tours: those of a caller may come without them. */
async function readTracks(rides) {
  const isRead = await loadMapData();
  const toursById = new Map(state.tours.map((tour) => [tour.id, tour]));
  return {
    // One that is missing hides nothing, so it stops the picture.
    allLines: isRead ? state.tours.map(trackOf) : [{ id: '', parts: [] }],
    lines: rides.map(({ tour, number, colour, dashed, isPlanned }) => ({
      ...trackOf(toursById.get(tour.id) ?? tour),
      number,
      colour,
      dashed,
      isPlanned,
    })),
  };
}

function photoImage(photoId) {
  const url = content.photos.find(({ imageId }) => imageId === photoId)?.url ?? '';
  // Only the last one is kept: a photo ready to be drawn takes megabytes.
  if (url !== loadedPhoto.url)
    loadedPhoto = { url, image: url ? loadPhoto(url) : Promise.resolve() };
  return loadedPhoto.image.then(
    (image) => ({ image, photoProblem: '' }),
    (error) => {
      console.warn(error);
      return { image: undefined, photoProblem: 'share.photoFailed' };
    },
  );
}

const ridden = () => content.rides.filter(({ isPlanned }) => !isPlanned);

const hasDate = () =>
  content.planned ? content.planned.startDate !== undefined : ridden().length > 0;

function dates() {
  const { planned } = content;
  const locale = i18n.intlLocale();
  if (planned) return formatTripDates(planned, locale);
  const { from, to } = collectionTotals(ridden().map(({ tour }) => tour));
  return formatDateRange({ from, to }, locale);
}

const plannedWord = () => t(content.planned ? 'planner.gpxName' : 'collection.planned');

/** The date, and that nobody has ridden this yet. */
const shownDate = ({ showsDate }) =>
  [ridden().length === 0 && plannedWord(), showsDate && hasDate() && dates()]
    .filter(Boolean)
    .join(' · ');

function picturedLines({ allLines, lines }, { hidesHome, radiusKm }) {
  if (!hidesHome) return wholeLines(lines);
  const start = content.planned?.start;
  return linesWithoutHome({ lines, allLines, start }, { radiusKm, shift: homeShift() });
}

function picturedFigures(lines, { hidesHome }) {
  const figures = hidesHome ? visibleFigures(lines) : wholeFigures(content.rides);
  return content.planned ? figuresOfTrip(figures, content.planned.dayCount) : figures;
}

/** What stands on the picture, and what the rider is told about it. */
function composePicture({ choices, read, image }) {
  const { lines, mostlyHiddenIds, problem } = picturedLines(read, choices);
  return {
    problem,
    mostlyHiddenIds,
    picture: {
      format: choices.format,
      title: content.title,
      date: shownDate(choices),
      figures: problem ? [] : figureTexts(picturedFigures(lines, choices)),
      lines,
      // The ground keeps empty where no picture leaves the dialog, as it always has.
      ...(problem
        ? {}
        : {
            behind: linesBehind({ lines, allLines: read.allLines }),
            // The homes of the lines as they were read, not as they may be hidden on the picture.
            homes: homesFor({
              lines: read.lines,
              allLines: read.allLines,
              start: content.planned?.start,
            }),
            circle: choices.hidesHome
              ? { radiusKm: choices.radiusKm, shift: homeShift() }
              : undefined,
          }),
      image,
    },
  };
}

function mostlyHiddenText(ids) {
  if (ids.length === 0) return '';
  const names = content.rides.map(({ tour }) => tour).filter(({ id }) => ids.includes(id));
  const more = names.length > MOST_NAMES ? ' …' : '';
  const shown = names.slice(0, MOST_NAMES).map(({ name }) => name);
  return t('share.mostlyHidden', { name: shown.join(', ') + more });
}

function report({ error, status }) {
  dom.shareError.textContent = error && t(error);
  setVisible(dom.shareError, error !== '');
  dom.shareStatus.textContent = status;
}

const handOverLabel = () => (canShareFiles() ? t('share.share') : t('share.save'));

function showButton(problem) {
  // A smaller distance helps there, trying again does not.
  dom.shareButton.disabled = problem === NOTHING_LEFT;
  const triesAgain = problem !== '' && problem !== NOTHING_LEFT;
  dom.shareButton.textContent = triesAgain ? t('sidebar.retry') : handOverLabel();
}

function describePreview({ title, date, figures }) {
  const parts = [title, date, ...figures.map(({ value, label }) => `${label} ${value}`)];
  const name = [t('share.previewAria'), ...parts.filter(Boolean)].join(', ');
  dom.sharePreview.setAttribute('aria-label', name);
}

/** What a picture is made of, once all of it is there; a slow one is announced. */
async function readParts({ photoId, isLatest }) {
  const waiting = setTimeout(() => {
    if (isLatest()) report({ error: '', status: t('share.preparing') });
  }, PREPARING_AFTER_MS);
  const [read, photo] = await Promise.all([tracks, photoImage(photoId), loadTitleFont()]);
  clearTimeout(waiting);
  return { read, ...photo };
}

async function makePicture(request) {
  const isLatest = () => request === requests;
  const choices = chosen();
  try {
    const { read, image, photoProblem } = await readParts({ ...choices, isLatest });
    if (!isLatest()) return null;
    const { picture, problem, mostlyHiddenIds } = composePicture({ choices, read, image });
    // One layout for the picture and its tiles alike: the tiles are placed by the very transform
    // the lines are drawn by. No tiles while no picture leaves the dialog, or the rider hides the
    // map; where the tiles cannot be read, the drawn ground stays instead (`share.mapFailed`).
    const layout = shareLayout({
      ...picture,
      photo: picture.image,
      measure: measureWith(dom.sharePreview.getContext('2d')),
    });
    const { tiles, problem: mapProblem } =
      problem || choices.hidesMap ? { tiles: [], problem: '' } : await mapBehind(layout);
    if (!isLatest()) return null;
    drawSharePicture({ canvas: dom.sharePreview, layout, image, tiles });
    describePreview(picture);
    showButton(problem);
    report({
      error: problem || photoProblem || mapProblem,
      status: problem ? '' : mostlyHiddenText(mostlyHiddenIds),
    });
    return problem ? null : await pictureFile({ canvas: dom.sharePreview, title: content.title });
  } catch (error) {
    console.error(error);
    if (isLatest()) {
      showButton('share.failed');
      report({ error: 'share.failed', status: '' });
    }
    return null;
  }
}

function redraw() {
  const lines = content.rides.map(({ tour, isPlanned }) => ({ id: tour.id, parts: [], isPlanned }));
  const kinds = picturedFigures(lines, chosen()).map(({ kind }) => kind);
  syncChoices({ kinds, hasDate: hasDate() });
  requests += 1;
  file = makePicture(requests);
  return file;
}

function readAndDraw() {
  tracks = readTracks(content.rides);
  return redraw();
}

function closeShareDialog() {
  closeModal(dom.shareModal);
  requests += 1;
  content = NO_CONTENT;
  loadedPhoto = { url: '', image: Promise.resolve() };
  // The next one must not show this picture while its own is made.
  dom.sharePreview.width = 0;
}

/**
 * Reads the lines of these rides, and the homes to hide, from all of the rider's tours itself: a
 * caller could forget a home. Without the map's data no picture may leave the dialog with home hidden.
 *
 * @param {{ title: string, rides: Ride[], photos: Picture[],
 *   planned?: import('../lib/tripPicture.js').Planned }} wanted `rides` as viewOf (collectionSaving.js) answers them, a
 *   single one without its number on the line, or the days of a trip that is `planned`; `photos` to
 *   choose from, the best first
 */
export async function openShareDialog(wanted) {
  await loadStyles('share');
  content = { ...NO_CONTENT, ...wanted };
  resetChoices(content);
  report({ error: '', status: '' });
  showButton('');
  openModal(dom.shareModal, closeShareDialog);
  await readAndDraw();
}

async function handOver() {
  const chosenFile = await file;
  if (!chosenFile) {
    await readAndDraw();
    return;
  }
  try {
    await handOverFile(chosenFile);
  } catch (error) {
    console.error(error);
    report({ error: 'share.failed', status: '' });
  }
}

dom.shareForm.addEventListener('submit', (event) => {
  event.preventDefault();
  handOver();
});
dom.shareForm.addEventListener('change', redraw);
wireModalClose({
  modal: dom.shareModal,
  closeButton: dom.closeShareButton,
  onClose: closeShareDialog,
});
