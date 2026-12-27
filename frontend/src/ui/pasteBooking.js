// Booking details out of a pasted text. It is read on the device (lib/bookingText.js), goes nowhere and
// is dropped with the dialog; what was found is taken over only after the rider has looked at it.
import { readBooking } from '../lib/bookingText.js';
import { formatDate } from '../lib/format.js';
import { stayFields } from '../lib/stayForm.js';
import * as i18n from './i18n.js';
import * as dom from './stayDom.js';
import { createTextSpan, hideElement, showElement } from './dom.js';
import { localToday } from './localToday.js';
import { closeModal, openModal } from './modal.js';
import { showNote } from './stayNote.js';

const t = i18n.t;

/** With the words of the fields they go into, in the order of a booking. */
const SINGLE_FIELDS = {
  checkInFrom: 'stay.checkInFrom',
  checkInUntil: 'stay.checkInUntil',
  checkOutUntil: 'stay.checkOutUntil',
  name: 'stay.name',
  address: 'stay.address',
  phone: 'stay.phone',
  website: 'stay.website',
};

/** @typedef {Record<string, string>} Fields by name, as they are typed */

/** @type {{ fields: Fields, onTake: (fields: Fields) => void }} */
let opened;
/** What each choice of the preview stands for. @type {Map<HTMLInputElement, Fields>} */
const offered = new Map();

/** @param {{ type: 'checkbox' | 'radio', isChecked: boolean, title: string, text: string, now?: string, values: Fields }} choice `now` is what the field holds already */
function createChoice({ type, isChecked, title, text, now = '', values }) {
  const input = document.createElement('input');
  Object.assign(input, { type, name: `booking-${type}`, checked: isChecked });
  offered.set(input, values);
  const label = document.createElement('label');
  label.className = 'booking-choice';
  label.append(
    input,
    createTextSpan('booking-choice-title', title),
    createTextSpan('booking-choice-text', text),
  );
  if (now && now !== text) {
    label.append(createTextSpan('booking-choice-now', t('stay.pasteInstead', { value: now })));
  }
  return label;
}

function createItem(...content) {
  const item = document.createElement('li');
  item.dataset.testid = 'booking-detail';
  item.append(...content);
  return item;
}

const nightsText = ({ bookedFrom, bookedNights }) =>
  [
    bookedFrom && formatDate(bookedFrom, i18n.intlLocale()),
    bookedNights && t('stay.nights', { count: Number(bookedNights) }),
  ]
    .filter(Boolean)
    .join(' · ');

/** The nights that are booked; where the text can be read in two ways, the rider says which. */
function nightItems(found, unclear) {
  const pick = ({ bookedFrom, bookedNights }) => ({ bookedFrom, bookedNights });
  const isUnclear = Object.keys(unclear).length > 0;
  const readings = [pick(found), ...(isUnclear ? [pick({ ...found, ...unclear })] : [])].map(
    (reading) => Object.fromEntries(Object.entries(reading).filter(([, value]) => value)),
  );
  if (Object.keys(readings[0]).length === 0) return [];
  const choices = readings.map((values, index) =>
    createChoice({
      type: isUnclear ? 'radio' : 'checkbox',
      isChecked: index === 0,
      values,
      title: t(values.bookedFrom ? 'stay.bookedFrom' : 'stay.bookedNights'),
      text: nightsText(values),
      now: isUnclear ? '' : nightsText(pick(opened.fields)),
    }),
  );
  if (!isUnclear) return [createItem(...choices)];
  const group = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = t('stay.pasteUnclear');
  group.append(legend, ...choices);
  return [createItem(group)];
}

const singleItems = (found) =>
  Object.entries(SINGLE_FIELDS)
    .filter(([field]) => found[field])
    .map(([field, title]) =>
      createItem(
        createChoice({
          type: 'checkbox',
          isChecked: true,
          title: t(title),
          text: found[field],
          now: opened.fields[field],
          values: { [field]: found[field] },
        }),
      ),
    );

function forgetFound() {
  offered.clear();
  dom.bookingFoundList.replaceChildren();
  hideElement(dom.bookingFound);
  showElement(dom.readBookingButton);
  showNote(dom.pasteBookingStatus, { text: '' });
}

function read() {
  forgetFound();
  const { found, unclear, isShortened } = readBooking(dom.pasteBookingText.value, {
    today: localToday(),
  });
  const fields = stayFields(found);
  const other = Object.fromEntries(
    Object.entries(unclear).map(([field, value]) => [field, String(value)]),
  );
  const items = [...nightItems(fields, other), ...singleItems(fields)];
  if (items.length === 0) {
    showNote(dom.pasteBookingStatus, { text: t('stay.pasteNothing'), isWarning: true });
    return;
  }
  if (isShortened) showNote(dom.pasteBookingStatus, { text: t('trip.textShortened') });
  dom.bookingFoundList.replaceChildren(...items);
  hideElement(dom.readBookingButton);
  showElement(dom.bookingFound);
  dom.bookingFoundTitle.focus();
}

function close() {
  dom.pasteBookingText.value = '';
  forgetFound();
  closeModal(dom.pasteBookingModal);
}

function take() {
  const taken = [...offered].filter(([input]) => input.checked).map(([, values]) => values);
  const { onTake } = opened;
  close();
  if (taken.length > 0) onTake(Object.assign({}, ...taken));
}

/** @param {{ fields: Fields, onTake: (fields: Fields) => void }} paste `fields` are those of the hotel as they are now */
export function openBookingPaste(paste) {
  opened = paste;
  openModal(dom.pasteBookingModal, close);
}

dom.closePasteBookingButton.addEventListener('click', close);
dom.pasteBookingForm.addEventListener('submit', (event) => {
  event.preventDefault();
  read();
});
dom.pasteBookingText.addEventListener('input', forgetFound);
dom.bookingFound.addEventListener('submit', (event) => {
  event.preventDefault();
  take();
});
