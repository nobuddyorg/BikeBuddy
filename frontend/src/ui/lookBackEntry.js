// The way into "Look back" from an open trip: offered as soon as a day of it is ridden, and what a trip that
// is over opens on. What is shown there loads with the first look at it.
import { formatTripDates, isOver } from '../lib/tripSummaries.js';
import { lookBackOfTrip } from '../lib/lookBack.js';
import { lookBackWords } from '../lib/lookBackWords.js';
import { activeDays } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import { hideElement, setVisible } from './dom.js';
import { announce, TRIP_CHANGED } from './events.js';
import { createFigure } from './figureList.js';
import { localToday } from './localToday.js';
import * as dom from './lookBackDom.js';
import { readRides } from './lookBackData.js';
import { ridesOf } from './plannedVsRidden.js';
import { lazily } from './screens.js';
import { state } from './state.js';
import { loadStyles } from './styles.js';
import { tripPanel } from './tripDom.js';
import { writeNote } from './tripDaySettings.js';
import { selectedInTrip, selectInTrip } from './tripSelection.js';
import { ownCover } from './tripStore.js';
import { goToView, isView, offerView, viewIsDrawing } from './tripView.js';

/** @typedef {import('./tripKnown.js').Known} Known */

const t = i18n.t;

const loadFrame = lazily(async () => {
  const [frame] = await Promise.all([import('./lookBack.js'), loadStyles('lookBack')]);
  return frame;
});
const loadStory = lazily(() => import('./dayStory.js'));

/** Tells the frame that the trip needs it no more, once it is there. */
let leaveFrame = () => {};

/** What was drawn last, while it is shown. @type {Known | undefined} */
let shown;
/** A trip that is over opens on it only once, not again after the rider went to its plan. */
let hasOpened = false;
/** The rides that were asked for in full, and what became of it. */
let reading = { key: '', text: '' };

const riddenIds = (known) =>
  activeDays(known.trip).flatMap(({ id }) => ridesOf(known, id).map((tour) => tour.id));

const isTripOver = ({ startDate, days }) =>
  isOver({ startDate, dayCount: days.filter(({ skipped }) => !skipped).length }, localToday());

async function shareRidden(lookBack) {
  const rides = lookBack.parts.flatMap(({ tourIds, number, colour, dashed }) =>
    tourIds.map((tourId) => ({
      tour: state.tours.find(({ id }) => id === tourId),
      number,
      colour,
      dashed,
    })),
  );
  const { openShareDialog } = await import('./shareDialog.js');
  await openShareDialog({ title: lookBack.name, rides, photos: lookBack.photos });
}

/** The figures and photos of the rides come one by one; what is there already is shown at once. */
async function readOnce(known) {
  const ids = riddenIds(known);
  const key = [...ids].sort().join();
  if (key === reading.key) return;
  reading = { key, text: t('lookBack.loading') };
  const failed = await readRides(ids);
  if (reading.key !== key) return;
  reading.text = failed.length > 0 ? t('lookBack.loadError') : '';
  if (shown) renderLookBack(shown);
}

function draw({ markDay, renderStory, showLookBack }) {
  const { trip, routes } = shown;
  const lookBack = lookBackOfTrip({
    trip: { ...trip, id: state.openCollectionId },
    routes,
    tours: state.tours,
    ownCover: ownCover(),
  });
  const words = lookBackWords({ t, locale: i18n.intlLocale() });
  const { startDate } = trip;
  const dayCount = activeDays(trip).length;
  dom.tripLookBackDates.textContent = startDate
    ? formatTripDates({ startDate, dayCount }, i18n.intlLocale())
    : '';
  dom.tripLookBackFigures.replaceChildren(...words.totals(lookBack).map(createFigure));
  dom.tripLookBackDescription.textContent = trip.description;
  setVisible(dom.tripLookBackDescription, trip.description !== '');
  dom.tripLookBackStatus.textContent = reading.text;
  const onSelect = (dayId) => selectInTrip({ dayId });
  renderStory({
    list: dom.tripStory,
    lookBack,
    selectedId: selectedInTrip().dayId,
    onSelect,
    onWrite: writeNote,
  });
  showLookBack({
    lookBack,
    panel: tripPanel,
    onSelect,
    onShare: () => shareRidden(lookBack),
    markPart: markDay,
  });
}

function hideLookBack() {
  shown = undefined;
  hideElement(dom.tripLookBack);
  leaveFrame();
}

async function loadAndDraw() {
  let screens;
  try {
    const [{ showLookBack, leaveLookBack }, { markDay, renderStory }] = await Promise.all([
      loadFrame(),
      loadStory(),
    ]);
    leaveFrame = () => leaveLookBack(tripPanel);
    screens = { showLookBack, markDay, renderStory };
  } catch (error) {
    console.warn(error); // without a network, and never loaded before: the plan is there
    offerView('look-back', false);
    hideLookBack();
    announce(TRIP_CHANGED);
    return;
  }
  // The trip was closed, or the rider is back at the plan.
  if (!shown) return;
  setVisible(dom.tripLookBack, true);
  draw(screens);
}

/** Called on each drawing of the open trip. @param {Known} known */
export function renderLookBack(known) {
  const isRidden = riddenIds(known).length > 0;
  const isFirst = !hasOpened;
  hasOpened = true;
  offerView('look-back', isRidden);
  if (isFirst && isRidden && isTripOver(known.trip) && !state.openDayId && isView('')) {
    goToView('look-back');
    // The map has drawn the plan already.
    announce(TRIP_CHANGED);
    return;
  }
  if (!isView('look-back')) {
    hideLookBack();
    return;
  }
  shown = known;
  readOnce(known);
  viewIsDrawing(loadAndDraw());
}

/** For the panel that closes or opens another trip. */
export function leaveLookBackOfTrip() {
  hasOpened = false;
  reading = { key: '', text: '' };
  hideLookBack();
}
