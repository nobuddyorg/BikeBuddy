// "Details" of a hotel: its booking and times, compared with the trip while they are typed, what else is
// worth knowing, and its alternatives.
import { stayArrival } from '../lib/dayTimes.js';
import { placeFrom } from '../lib/placeArea.js';
import {
  linkOf,
  nightsFor,
  statusChoices,
  stayBooking,
  stayEdit,
  stayFields,
  typedStay,
  usualCurrency,
  wrongContacts,
} from '../lib/stayForm.js';
import { editStay, removeStay } from '../lib/tripChanges.js';
import * as i18n from './i18n.js';
import * as dom from './stayDom.js';
import { hideElement, isHidden, setVisible } from './dom.js';
import { createForm } from './editForm.js';
import { TRIP_CHANGED, whenAnnounced } from './events.js';
import { closeModal } from './modal.js';
import {
  openAlternativeSearch,
  openMoveNightDialog,
  setup as setupMoveNight,
} from './moveNight.js';
import { openBookingPaste } from './pasteBooking.js';
import { createPlaceField } from './placeField.js';
import { openStayCompare } from './stayCompare.js';
import { dayText, takeAlternative } from './stayMoves.js';
import { showNote } from './stayNote.js';
import { applyWithUndo } from './tripNotice.js';
import { tripWords } from './tripSentences.js';
import { routes, trip } from './tripStore.js';
import { applyChange } from './tripTalk.js';

const t = i18n.t;

const BOOKING_IS_RIGHT = ['fits', 'notBooked', 'unknown'];
const ARRIVAL_IS_RIGHT = ['fits', 'unknown'];

const inputs = {
  status: dom.stayStatus,
  bookedFrom: dom.stayBookedFrom,
  bookedNights: dom.stayBookedNights,
  checkInFrom: dom.stayCheckInFrom,
  checkInUntil: dom.stayCheckInUntil,
  checkOutUntil: dom.stayCheckOutUntil,
  name: dom.stayName,
  address: dom.stayAddress,
  phone: dom.stayPhone,
  website: dom.stayWebsite,
  price: dom.stayPrice,
  currency: dom.stayCurrency,
  note: dom.stayNote,
};

const { open: openForm, save: saveForm } = createForm({
  ...{ modal: dom.stayModal, closeButton: dom.closeStayButton, form: dom.stayForm, inputs },
});

let shownId = '';
let morningSearch;

const stayOf = (stayId) => trip()?.stays.find(({ id }) => id === stayId);
const nameOf = ({ name }) => name || t('stay.unnamed');
const alternativesOf = ({ id }) => trip().stays.filter(({ alternativeTo }) => alternativeTo === id);
const nightsOf = (stay) => nightsFor(trip(), stay)[0];

const typed = () =>
  Object.fromEntries(Object.entries(inputs).map(([name, { value }]) => [name, value.trim()]));

function renderStatusChoices(stay) {
  const { value } = dom.stayStatus;
  const choices = statusChoices(trip(), stay);
  dom.stayStatus.replaceChildren(
    ...choices.map((status) => new Option(t(`stay.${status}`), status)),
  );
  // A draft keeps what was chosen in it.
  dom.stayStatus.value = choices.includes(value) ? value : stay.status;
}

/** Both or neither, as the API stores them; a field nobody sees must not stop the form. */
function requireWholeBooking() {
  const { status, bookedFrom, bookedNights } = typed();
  const isBooking = status !== 'idea';
  setVisible(dom.stayBooking, isBooking);
  dom.stayBookedFrom.required = isBooking && bookedNights !== '';
  dom.stayBookedNights.required = isBooking && bookedFrom !== '';
  dom.stayBookedNights.disabled = !isBooking;
  dom.stayBookedFrom.disabled = !isBooking;
}

function checkContacts() {
  const { phone, website } = typed();
  const wrong = wrongContacts({ phone, website });
  dom.stayPhone.setCustomValidity(wrong.phone ? t('stay.phoneInvalid') : '');
  dom.stayWebsite.setCustomValidity(wrong.website ? t('stay.websiteInvalid') : '');
  const link = linkOf(website);
  setVisible(dom.stayOpenWebsite, link !== '');
  if (link) dom.stayOpenWebsite.href = link;
}

/** What the fields mean for the trip, as they are now. */
function checkFields() {
  requireWholeBooking();
  checkContacts();
  const stay = typedStay(stayOf(shownId), typed());
  const booking = stayBooking(trip(), stay);
  showNote(dom.stayBookingFit, {
    text: tripWords().booking(booking),
    isWarning: !BOOKING_IS_RIGHT.includes(booking.kind),
  });
  const arrival = stayArrival(trip(), { stay, routes: routes() });
  showNote(dom.stayArrival, {
    text: arrival ? tripWords().arrival(arrival.fit, arrival.arriveMinute) : '',
    isWarning: arrival !== undefined && !ARRIVAL_IS_RIGHT.includes(arrival.fit.kind),
  });
}

/** A hotel that gets booked is most likely booked for the nights of the trip. */
function suggestNights() {
  const { status, bookedFrom, bookedNights } = typed();
  const run = nightsOf(stayOf(shownId));
  if (status !== 'booked' || bookedFrom || bookedNights || !run?.arrives) return;
  dom.stayBookedFrom.value = run.arrives;
  dom.stayBookedNights.value = String(run.nights);
}

function renderAlternatives(stay) {
  const names = alternativesOf(stay).map(nameOf);
  setVisible(dom.stayAlternatives, nightsOf(stay)?.stayId === stay.id);
  setVisible(dom.stayAlternativesTitle, names.length > 0);
  setVisible(dom.stayAlternativeNames, names.length > 0);
  setVisible(dom.compareStaysButton, names.length > 0);
  dom.stayAlternativeNames.textContent = names.join(', ');
}

function renderMorning({ wakeUpAt }) {
  setVisible(dom.removeWakeUpButton, wakeUpAt !== undefined);
  setVisible(dom.stayWakeUpSearch, wakeUpAt === undefined);
  dom.stayWakeUpPlace.textContent = wakeUpAt
    ? t('stay.wakeUpFrom', { place: wakeUpAt.name })
    : t('stay.wakeUpHint');
}

/** All but the fields, which hold what is typed. */
function renderAround() {
  const stay = stayOf(shownId);
  const run = nightsOf(stay);
  const isSleptAt = run?.stayId === stay.id;
  dom.stayTitle.textContent = nameOf(stay);
  dom.stayAbout.textContent = run
    ? `${dayText(run.dayIds[0])} · ${t('stay.nights', { count: run.nights })}`
    : '';
  setVisible(dom.moveThisNightButton, isSleptAt);
  setVisible(dom.takeStayButton, run !== undefined && !isSleptAt);
  setVisible(dom.removeStayButton, !isSleptAt);
  setVisible(dom.stayWakeUp, isSleptAt);
  renderAlternatives(stay);
  renderMorning(stay);
}

function save(changed) {
  const stay = stayOf(shownId);
  if (!stay) return;
  // The field may show the usual currency of the trip, which is stored only with a price.
  const { changes, unset } = stayEdit(stay, { currency: typed().currency, ...changed });
  if (Object.keys(changes).length + unset.length === 0) return;
  applyChange(editStay(trip(), { stayId: shownId, changes, unset, newStayId: shownId }), {
    label: t('trip.did.stay', { place: nameOf(stay) }),
  });
}

/** Saves what is typed first: the trip saves by itself, so nothing may be lost on the way. What opens lies on top of this dialog and leads back to it. @param {() => void} next */
function saveThen(next) {
  if (!dom.stayForm.reportValidity()) return;
  saveForm();
  hideElement(dom.stayUnsaved);
  next();
}

const close = () => closeModal(dom.stayModal);

/** @param {{ stayId: string }} choice */
export function openStayDialog({ stayId }) {
  const stay = stayOf(stayId);
  if (!stay) return;
  shownId = stayId;
  morningSearch.clear();
  dom.stayMore.open = false;
  renderStatusChoices(stay);
  renderAround();
  const { isKept } = openForm({
    key: stayId,
    values: { ...stayFields(stay), currency: stay.price?.currency ?? usualCurrency(trip()) },
    onSave: save,
  });
  setVisible(dom.stayUnsaved, isKept);
  checkFields();
}

function wakeUpAt(found) {
  morningSearch.clear();
  changeMorning({ changes: { wakeUpAt: placeFrom(found) } });
}

const changeMorning = (morning) =>
  applyChange(editStay(trip(), { changes: {}, ...morning, stayId: shownId, newStayId: shownId }), {
    label: t('trip.did.stay', { place: nameOf(stayOf(shownId)) }),
  });

function remove() {
  const stay = stayOf(shownId);
  close();
  applyWithUndo(removeStay(trip(), { stayId: shownId }), {
    label: t('trip.did.stayRemoved', { place: nameOf(stay) }),
  });
}

const compare = () => openStayCompare({ stayId: shownId, closeDetails: close, openStayDialog });

/** What the booking says is only typed: the rider still sees it beside the trip, and saves it. */
function takeBooking(fields) {
  for (const [name, value] of Object.entries(fields)) inputs[name].value = value;
  if (dom.stayStatus.value === 'idea') dom.stayStatus.value = 'booked';
  if (fields.name || fields.address || fields.checkOutUntil) dom.stayMore.open = true;
  checkFields();
}

whenAnnounced(TRIP_CHANGED, () => {
  if (isHidden(dom.stayModal)) return;
  if (!stayOf(shownId)) {
    close();
    return;
  }
  renderAround();
  checkFields();
});

export function setup() {
  setupMoveNight();
  morningSearch = createPlaceField({
    ...{ container: dom.stayWakeUpSearch, label: t('stay.search'), onPick: wakeUpAt },
  });
  hideElement(dom.stayOpenWebsite);
  dom.stayStatus.addEventListener('change', () => {
    suggestNights();
    checkFields();
  });
  for (const input of Object.values(inputs)) input.addEventListener('input', checkFields);
  // A field that is folded away could not say what is wrong with it.
  dom.stayMore.addEventListener('invalid', () => (dom.stayMore.open = true), true);
  dom.pasteBookingButton.addEventListener('click', () =>
    openBookingPaste({ fields: typed(), onTake: takeBooking }),
  );
  dom.moveThisNightButton.addEventListener('click', () =>
    saveThen(() =>
      openMoveNightDialog({ dayId: nightsOf(stayOf(shownId)).dayIds[0], onDone: close }),
    ),
  );
  dom.takeStayButton.addEventListener('click', () =>
    saveThen(() => {
      close();
      takeAlternative(shownId);
    }),
  );
  dom.compareStaysButton.addEventListener('click', () => saveThen(compare));
  dom.addAlternativeButton.addEventListener('click', () =>
    saveThen(() => {
      const stay = stayOf(shownId);
      openAlternativeSearch({ stay, dayIds: nightsOf(stay).dayIds });
    }),
  );
  dom.removeWakeUpButton.addEventListener('click', () => changeMorning({ unset: ['wakeUpAt'] }));
  dom.removeStayButton.addEventListener('click', remove);
}
