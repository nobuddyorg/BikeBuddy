// Where to sleep: by typing, from the hotels nearby, or pushed along the route. The same dialog finds an
// alternative to a hotel.
import { nightOf, stayFrom } from '../lib/nightMoves.js';
import { activeDays, runDayIds, stayIdOf } from '../lib/tripDays.js';
import { addStay } from '../lib/tripChanges.js';
import * as i18n from './i18n.js';
import * as dom from './stayDom.js';
import { setVisible } from './dom.js';
import { clearFound, showFound } from './foundPins.js';
import { map, positionOf } from './map.js';
import { closeModal, openModal, wireModalClose } from './modal.js';
import { createPlaceField } from './placeField.js';
import { createPlaceRow } from './placeSearch.js';
import { lookUpPlaces } from './mapServices.js';
import { canPush, hidePush, setupPush, startPush } from './pushNight.js';
import {
  changesAt,
  dayText,
  focusNight,
  leaveNightOpen,
  moveNightTo,
  sleepAtStart,
} from './stayMoves.js';
import { trip } from './tripStore.js';
import { applyChange } from './tripTalk.js';

export { moveNightTo } from './stayMoves.js';

const t = i18n.t;

/** @typedef {{ dayId: string, night: import('../lib/nightMoves.js').Night, alternativeTo: string, onDone: () => void }} Search `alternativeTo` is '' while the night itself moves; `onDone` closes what this lies on */

let search;
/** @type {Search} */
let wanted;
let hotelsAsked = 0;

const describe = (place) => changesAt(wanted.night, place).join(' · ');

function clearHotels() {
  hotelsAsked += 1;
  clearFound();
  dom.hotelList.replaceChildren();
  dom.hotelsStatus.textContent = '';
}

/** One way at a time has its answers below. */
function clearWays() {
  clearHotels();
  hidePush();
}

/** With all that is still asked for: a late answer would draw its pins on the map. */
function closeDialog() {
  closeModal(dom.moveNightModal);
  search.clear();
  clearWays();
}

function close() {
  closeDialog();
  focusNight(wanted.dayId);
}

/** @param {Promise<boolean>} done stays open for another choice if it was not done */
async function closeWhen(done) {
  if (!(await done)) return;
  closeDialog();
  wanted.onDone();
  focusNight(wanted.dayId);
}

function addAlternative(place) {
  const stay = { ...stayFrom(place, crypto.randomUUID()), alternativeTo: wanted.alternativeTo };
  if (applyChange(addStay(trip(), { stay }), { label: t('trip.did.stayAdded') })) close();
}

function take(place) {
  if (!trip()) return;
  if (wanted.alternativeTo) addAlternative(place);
  else closeWhen(moveNightTo({ dayId: wanted.dayId, place }));
}

async function showHotels() {
  search.clear();
  clearWays();
  const asked = hotelsAsked;
  dom.hotelsStatus.textContent = t('stay.nearbySearching');
  const { answer, problem } = await lookUpPlaces({ stays: true, at: whereNow() });
  if (asked !== hotelsAsked || !trip()) return;
  const places = answer?.places ?? [];
  dom.hotelsStatus.textContent = problem ?? (places.length === 0 ? t('stay.nearbyNone') : '');
  dom.hotelList.replaceChildren(
    ...places.map((place) => createPlaceRow(place, { onPick: take, describe })),
  );
  showFound(places, dom.hotelList.children);
  if (places.length === 0) return;
  dom.hotelsNearbyButton.scrollIntoView({ block: 'start' });
}

/** Where the night is; while it is open, the last place the day leads to. */
function whereNow() {
  const { at, before, after } = wanted.night;
  const { lat, lon } = at ?? before?.place ?? after?.place ?? positionOf(map.getCenter());
  return { lat, lon };
}

function open({ title, about, ...asked }) {
  wanted = asked;
  const { dayId, night, alternativeTo } = asked;
  const { end } = trip().days.find(({ id }) => id === dayId);
  const isMove = alternativeTo === '';
  search.clear();
  clearWays();
  dom.moveNightTitle.textContent = title;
  dom.moveNightNow.textContent = about;
  setVisible(dom.hotelsNearbyButton, Boolean(night.at ?? night.before ?? night.after));
  setVisible(dom.pushAlongButton, isMove && canPush(night));
  const isLast = activeDays(trip()).at(-1)?.id === night.dayIds.at(-1);
  setVisible(dom.nightAtStartButton, isMove && isLast && end.kind !== 'start');
  setVisible(dom.nightOpenButton, isMove && end.kind !== 'open');
  openModal(dom.moveNightModal, close);
}

/**
 * Asks where to sleep after a day, for the first time or instead of the hotel it has.
 *
 * @param {{ dayId: string, onDone?: () => void }} night
 */
export function openMoveNightDialog({ dayId, onDone = () => {} }) {
  const day = trip()?.days.find(({ id }) => id === dayId);
  if (!day) return;
  const stay = trip().stays.find(({ id }) => id === stayIdOf(day));
  open({
    title: t(day.end.kind === 'open' ? 'trip.openNight' : 'trip.moveNightTitle'),
    about: [dayText(dayId), stay?.name].filter(Boolean).join(' · '),
    dayId,
    onDone,
    night: nightOf(trip(), runDayIds(trip(), dayId)),
    alternativeTo: '',
  });
}

/** Finds another hotel to compare with this one. @param {{ stay: import('../lib/tripDays.js').Stay, dayIds: string[] }} night */
export function openAlternativeSearch({ stay, dayIds }) {
  open({
    title: t('stay.addAlternative'),
    about: [dayText(dayIds[0]), stay.name].filter(Boolean).join(' · '),
    dayId: dayIds[0],
    night: nightOf(trip(), dayIds),
    alternativeTo: stay.id,
    onDone: () => {},
  });
}

export function setup() {
  search = createPlaceField({
    container: dom.moveNightSearch,
    label: t('stay.search'),
    onPick: take,
    describe,
    near: whereNow,
    onList: showFound,
  });
  setupPush({ take });
  dom.moveNightSearch.addEventListener('submit', clearWays);
  dom.hotelsNearbyButton.addEventListener('click', showHotels);
  dom.pushAlongButton.addEventListener('click', () => {
    search.clear();
    clearHotels();
    startPush(wanted.night);
  });
  dom.nightAtStartButton.addEventListener('click', () => closeWhen(sleepAtStart(wanted.dayId)));
  dom.nightOpenButton.addEventListener('click', () => closeWhen(leaveNightOpen(wanted.dayId)));
  wireModalClose({
    modal: dom.moveNightModal,
    closeButton: dom.closeMoveNightButton,
    onClose: close,
  });
}
