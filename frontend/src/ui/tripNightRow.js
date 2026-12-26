// The night between two days: the hotel with its booking and its days of rest, or the question where to
// sleep.
import { endPlace } from '../lib/tripNames.js';
import * as i18n from './i18n.js';
import { createIcon, createTextSpan } from './dom.js';
import {
  createActionButton,
  createGroup,
  createIconAction,
  createParagraph,
  createTextAction,
  createWarning,
} from './tripElements.js';
import { showItems } from './keyedList.js';
import { placeName } from './tripStopRow.js';
import { tripWords } from './tripSentences.js';

const t = i18n.t;

const STATUS_KEYS = {
  idea: 'stay.idea',
  booked: 'stay.booked',
  toCancel: 'stay.toCancel',
  cancelled: 'stay.cancelled',
};
/** What a booking and the trip agree on, or what there is no booking to say of. */
const NO_PROBLEM = ['fits', 'notBooked', 'unknown'];
const LATE = ['late', 'tight'];

/** @typedef {Extract<import('../lib/tripListRows.js').Row, { kind: 'night' }>} Night */

/** With the number of nights, if there are several. */
function createBed(nights) {
  const bed = document.createElement('span');
  bed.className = 'trip-bed';
  bed.setAttribute('aria-hidden', 'true');
  bed.append(createIcon('bed'));
  if (nights > 1) bed.append(createTextSpan('trip-bed-nights', String(nights)));
  return bed;
}

function createNightText({ name, meta }) {
  const text = document.createElement('span');
  text.className = 'trip-row-text';
  text.append(createTextSpan('trip-night-name', name));
  if (meta) text.append(' ', createTextSpan('trip-row-meta', meta));
  return text;
}

function createStayButton({ ids, nights, text, isSelected }) {
  const button = createActionButton({ action: 'select-stay', ids, className: 'trip-row-main' });
  button.setAttribute('aria-expanded', String(isSelected));
  button.append(createBed(nights), createNightText(text));
  return button;
}

/** Two buttons and between them the count, which a screen reader hears of. */
function createStepper({ dayId, restCount, place }) {
  const count = document.createElement('output');
  count.className = 'trip-rest-count';
  count.dataset.testid = 'trip-rest-count';
  count.textContent = restCount > 0 ? t('trip.restDay', { count: restCount }) : t('trip.noRestDay');
  const [fewer, more] = [
    { action: 'fewer-rests', label: t('trip.fewerRestAria', { place }), icon: 'minus' },
    { action: 'more-rests', label: t('trip.moreRestAria', { place }), icon: 'plus' },
  ].map((step) => createIconAction({ ...step, ids: { dayId } }));
  fewer.disabled = restCount === 0;
  return createGroup({ className: 'trip-stepper' }, [count, fewer, more]);
}

function sentencesOf({ dayId, stayId }, known) {
  const words = tripWords();
  const booking = known.fits.find((fit) => fit.stayId === stayId)?.booking;
  const arrival = known.arrivals.get(dayId);
  const arrives = arrival && words.arrival(arrival.fit, arrival.arriveMinute);
  const isLate = LATE.includes(arrival?.fit.kind);
  const doesNotFit = booking && !NO_PROBLEM.includes(booking.kind);
  return {
    warnings: [doesNotFit && words.booking(booking), isLate && arrives].filter(Boolean),
    arrives: isLate ? '' : arrives,
  };
}

function stayItems(night, { known, isSelected, isStepped }) {
  const { dayId, end, nights, restCount } = night;
  const { stayId } = end;
  const stay = known.trip.stays.find(({ id }) => id === stayId);
  const place = placeName(endPlace(known.trip, end));
  const ids = { dayId, stayId };
  const status = t(STATUS_KEYS[stay.status]);
  const meta = nights > 1 ? `${status} · ${t('stay.nights', { count: nights })}` : status;
  const { warnings, arrives } = sentencesOf({ dayId, stayId }, known);
  const button = { ids, nights, text: { name: place, meta }, isSelected };
  const actions = [
    { action: 'open-stay', label: t('stay.details') },
    { action: 'move-night', label: t('trip.moveNight') },
  ];
  return [
    { key: 'head', look: button, create: () => createStayButton(button) },
    ...warnings.map((text) => ({ key: text, create: () => createWarning(text) })),
    ...(isSelected && arrives
      ? [
          {
            key: arrives,
            create: () => createParagraph({ className: 'trip-night-arrival', text: arrives }),
          },
        ]
      : []),
    ...(isSelected || isStepped || restCount > 0
      ? [
          {
            key: 'stepper',
            look: [restCount, place],
            create: () => createStepper({ dayId, restCount, place }),
          },
        ]
      : []),
    ...(isSelected
      ? [
          {
            key: 'actions',
            create: () =>
              createGroup(
                { className: 'trip-night-actions' },
                actions.map((action) => createTextAction({ ...action, ids })),
              ),
          },
        ]
      : []),
  ];
}

function createPlainNight({ text, action }) {
  return createGroup({ className: 'trip-night-line' }, [
    createBed(1),
    createNightText({ name: text }),
    createTextAction(action),
  ]);
}

/** A place without a hotel, or none at all yet. */
function plainItems({ dayId, end }, { known }) {
  const isOpen = end.kind === 'open';
  const text = isOpen ? t('trip.openNight') : placeName(endPlace(known.trip, end));
  const label = t(isOpen ? 'trip.chooseNight' : 'trip.moveNight');
  const action = { action: 'move-night', ids: { dayId }, label };
  return [{ key: 'night', look: [text, label], create: () => createPlainNight({ text, action }) }];
}

/**
 * @param {Night} night
 * @param {{ known: import('./tripKnown.js').Known, selection: import('./tripSelection.js').Selection,
 *   steppedDayId: string }} drawn
 */
export function nightRow(night, { known, selection, steppedDayId }) {
  const { dayId, end } = night;
  const isSelected = selection.stayId !== '' && selection.stayId === end.stayId;
  const items = end.kind === 'stay' ? stayItems : plainItems;
  return {
    key: `night ${dayId}`,
    create() {
      const row = document.createElement('li');
      row.dataset.testid = 'trip-night';
      return row;
    },
    update(row) {
      row.className = `trip-night trip-night-${end.kind}`;
      row.classList.toggle('selected', isSelected);
      showItems(row, items(night, { known, isSelected, isStepped: steppedDayId === dayId }));
    },
  };
}
