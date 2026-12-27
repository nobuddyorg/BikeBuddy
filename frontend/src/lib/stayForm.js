// @ts-check

import { bookingFit } from './bookingFit.js';
import { isSafeLink } from './safeLink.js';
import { nightsAt } from './tripDays.js';
import { formatClock } from './format.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripDays.js').Stay} Stay */
/**
 * @typedef {Record<'status' | 'bookedFrom' | 'bookedNights' | 'checkInFrom' | 'checkInUntil' | 'checkOutUntil'
 *   | 'name' | 'address' | 'phone' | 'website' | 'price' | 'currency' | 'note', string>} StayFields as they are
 *   typed, '' for nothing
 */

const PHONE = /^[+0-9 ()/.-]{3,30}$/;
const MINUTES_PER_HOUR = 60;
const USUAL_CURRENCY = 'EUR';

const minuteOf = (/** @type {string} */ clock) => {
  const [hours, minutes] = clock.split(':').map(Number);
  return hours * MINUTES_PER_HOUR + minutes;
};

/** @template T @param {T | undefined} value @param {(value: T) => string} [write] */
const written = (value, write = String) => (value === undefined ? '' : write(value));

/** What a hotel, or what was read about one, shows in its fields. @param {Partial<Stay>} stay @returns {StayFields} */
export const stayFields = (stay) => ({
  status: written(stay.status),
  bookedFrom: written(stay.bookedFrom),
  bookedNights: written(stay.bookedNights),
  checkInFrom: written(stay.checkInFromMinute, formatClock),
  checkInUntil: written(stay.checkInUntilMinute, formatClock),
  checkOutUntil: written(stay.checkOutUntilMinute, formatClock),
  name: written(stay.name),
  address: written(stay.address),
  phone: written(stay.phone),
  website: written(stay.website),
  price: written(stay.price?.amount),
  currency: written(stay.price?.currency),
  note: written(stay.note),
});

/** The one the rider pays in elsewhere on this trip. @param {Trip} trip */
export const usualCurrency = ({ stays }) =>
  stays.flatMap(({ price }) => (price ? [price.currency] : []))[0] ?? USUAL_CURRENCY;

/** Without the odd spaces of a copied one. @param {string} text */
const asPhone = (text) => text.replace(/\s+/g, ' ').trim();
/** A link as riders type one, "hotel.example/rooms". @param {string} text */
const asLink = (text) => text.trim() && `https://${text.trim().replace(/^https?:\/\//i, '')}`;

/** A safe link to a site with a full name. @param {string} link */
const isSiteLink = (link) => isSafeLink(link) && new URL(link).hostname.includes('.');

/** Which of these texts the API would refuse. @param {{ phone: string, website: string }} typed */
export function wrongContacts({ phone, website }) {
  const [number, link] = [asPhone(phone), asLink(website)];
  return {
    phone: number !== '' && !PHONE.test(number),
    website: link !== '' && !isSiteLink(link),
  };
}

/** The link to open, '' while there is none. @param {string} website */
export const linkOf = (website) => (isSiteLink(asLink(website)) ? asLink(website) : '');

/** @param {StayFields} fields @returns {Record<string, any>} all of a stay, undefined for what it has not */
function stayValues({ status, name, address, note, phone, website, currency, ...fields }) {
  const isBooking = status !== 'idea' && fields.bookedFrom !== '' && fields.bookedNights !== '';
  const optional = (/** @type {string} */ text, /** @type {(text: string) => any} */ read) =>
    text === '' ? undefined : read(text);
  return {
    status,
    name,
    address,
    note,
    bookedFrom: isBooking ? fields.bookedFrom : undefined,
    bookedNights: isBooking ? Number(fields.bookedNights) : undefined,
    checkInFromMinute: optional(fields.checkInFrom, minuteOf),
    checkInUntilMinute: optional(fields.checkInUntil, minuteOf),
    checkOutUntilMinute: optional(fields.checkOutUntil, minuteOf),
    phone: optional(phone, asPhone),
    website: optional(website, asLink),
    price: optional(fields.price, (amount) => ({
      amount: Number(amount),
      currency: currency.toUpperCase() || USUAL_CURRENCY,
    })),
  };
}

const isSame = (/** @type {any} */ one, /** @type {any} */ other) =>
  JSON.stringify(one) === JSON.stringify(other);

/**
 * What the typed fields change of a stay; only that, so what another device changed meanwhile stays.
 *
 * @param {Stay} stay @param {Partial<StayFields>} typed the fields that were changed
 * @returns {{ changes: Partial<Stay>, unset: string[] }}
 */
export function stayEdit(stay, typed) {
  const before = /** @type {Record<string, any>} */ (stay);
  const after = stayValues({ ...stayFields(stay), ...typed });
  const changedFields = Object.keys(after).filter((field) => !isSame(before[field], after[field]));
  return {
    changes: Object.fromEntries(
      changedFields
        .filter((field) => after[field] !== undefined)
        .map((field) => [field, after[field]]),
    ),
    unset: changedFields.filter((field) => after[field] === undefined),
  };
}

/** The stay as it would be with what is typed so far. @param {Stay} stay @param {Partial<StayFields>} typed @returns {Stay} */
export function typedStay(stay, typed) {
  const { changes, unset } = stayEdit(stay, typed);
  const kept = Object.entries(stay).filter(([field]) => !unset.includes(field));
  return /** @type {Stay} */ ({ ...Object.fromEntries(kept), ...changes });
}

/** The nights of the trip at a stay, or at the one it is an alternative to. @param {Trip} trip @param {Stay} stay */
export const nightsFor = (trip, { id, alternativeTo }) =>
  nightsAt(trip).filter(({ stayId }) => stayId === (alternativeTo ?? id));

/** Whether the booking is for the nights of the trip; that of an alternative, for those it would take. @param {Trip} trip @param {Stay} stay */
export const stayBooking = (trip, stay) =>
  bookingFit({ stay: { ...stay, id: stay.alternativeTo ?? stay.id }, runs: nightsAt(trip) });

/** What a booking of a stay can be: nobody cancels where they sleep. @param {Trip} trip @param {Stay} stay @returns {Stay['status'][]} */
export function statusChoices(trip, { id, status }) {
  if (status === 'toCancel' || status === 'cancelled') return ['toCancel', 'cancelled'];
  const isSleptAt = nightsAt(trip).some(({ stayId }) => stayId === id);
  return status === 'booked' && !isSleptAt ? ['idea', 'booked', 'toCancel'] : ['idea', 'booked'];
}
