// @ts-check

import { nightsAt } from './tripDays.js';

/** @typedef {import('./tripDays.js').Money} Money */
/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripDays.js').Costs} Costs */
/**
 * @typedef {{ key: string, name: string, stayId?: string, isFuel?: true, costId?: string,
 *   planned?: Money, paid?: Money }} CostRow `costId` once there is a line of its own; the name and price
 *   of a hotel are those of the hotel, and once it is gone the name is what the line kept
 */
/** @typedef {{ currency: string, planned: number, paid: number }} CostSum */

const CENTS = 100;
const KM_PER_USE = 100;
const MOST = 1_000_000;

/** @param {number} amount */
const toCents = (amount) => Math.round(amount * CENTS);

/** "1 234", as French writes it. */
const SPACED = /^\d{1,3}(?:\s\d{3})+(?=$|[.,])/;
/** "1.234,56" or "1,234.56": thousands apart and another sign before the decimals. */
const GROUPED = /^\d{1,3}([.,])\d{3}(?:\1\d{3})*(?!\1)[.,]\d+$/;

/**
 * A number as typed, with a comma or a point; undefined for what is none. With more decimals than there
 * can be, a single comma or point may stand for thousands, as in "1.250".
 *
 * @param {string} text @param {number} mostDecimals
 */
export function decimalOf(text, mostDecimals) {
  const typed = text.trim().replace(SPACED, (whole) => whole.replaceAll(/\s/g, ''));
  const grouped = GROUPED.exec(typed);
  const digits = grouped ? typed.replaceAll(grouped[1], '') : typed;
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(digits);
  if (!match) return undefined;
  const [, whole, decimals = ''] = match;
  const value = Number(`${whole}.${decimals}`);
  return decimals.length > mostDecimals || value > MOST ? undefined : value;
}

/** The hotels one sleeps at, each once, with what was paid for it. @param {Trip} trip @param {Costs} costs @returns {CostRow[]} */
function hotelRows(trip, { lines }) {
  const slept = [...new Set(nightsAt(trip).map(({ stayId }) => stayId))];
  return slept.map((stayId) => {
    const { name, address, price } = /** @type {import('./tripDays.js').Stay} */ (
      trip.stays.find(({ id }) => id === stayId)
    );
    const line = lines.find((other) => other.stayId === stayId);
    return {
      key: stayId,
      name: name || address,
      stayId,
      ...(line && { costId: line.id, paid: line.paid }),
      ...(price && { planned: price }),
    };
  });
}

/** @param {Costs} costs @param {number} plannedKm @returns {Money | undefined} */
function fuelPrice({ litresPer100Km, pricePerLitre }, plannedKm) {
  if (!litresPer100Km || !pricePerLitre || plannedKm === 0) return undefined;
  const { amount, currency } = pricePerLitre;
  const litres = (plannedKm / KM_PER_USE) * litresPer100Km;
  return { amount: toCents(litres * amount) / CENTS, currency };
}

/** None while there is nothing to say. @param {Costs} costs @param {number} plannedKm @returns {CostRow[]} */
function fuelRows(costs, plannedKm) {
  const line = costs.lines.find(({ isFuel }) => isFuel);
  const planned = fuelPrice(costs, plannedKm);
  if (!line && !planned) return [];
  return [
    {
      key: 'fuel',
      name: '',
      isFuel: true,
      ...(line && { costId: line.id, paid: line.paid }),
      ...(planned && { planned }),
    },
  ];
}

/** What the rider wrote, and what was paid for a hotel where nobody sleeps any more. @param {Costs} costs @param {CostRow[]} hotels @returns {CostRow[]} */
const ownRows = ({ lines }, hotels) =>
  lines
    .filter(({ id, isFuel }) => !isFuel && !hotels.some(({ costId }) => costId === id))
    .map(({ id, ...line }) => ({ key: id, costId: id, ...line }));

/** None of what costs nothing. @param {CostRow[]} rows @returns {CostSum[]} */
function sumsOf(rows) {
  /** @type {Map<string, { planned: number, paid: number }>} in cents, which add up without a rounding error */
  const cents = new Map();
  for (const row of rows) {
    for (const kind of /** @type {const} */ (['planned', 'paid'])) {
      const money = row[kind];
      if (!money) continue;
      const sum = cents.get(money.currency) ?? { planned: 0, paid: 0 };
      cents.set(money.currency, { ...sum, [kind]: sum[kind] + toCents(money.amount) });
    }
  }
  return [...cents]
    .filter(([, { planned, paid }]) => planned + paid > 0)
    .map(([currency, { planned, paid }]) => ({
      currency,
      planned: planned / CENTS,
      paid: paid / CENTS,
    }));
}

/**
 * All that a trip costs: its hotels, the fuel for the planned routes, and what the rider wrote.
 *
 * There is a sum for each currency.
 *
 * @type {(trip: Trip, way: { plannedKm: number }) =>
 *   { rows: CostRow[], sums: CostSum[], hotelsWithoutPrice: number }}
 */
export function tripCosts(trip, { plannedKm }) {
  const { costs = { lines: [] } } = trip;
  const hotels = hotelRows(trip, costs);
  const rows = [...hotels, ...fuelRows(costs, plannedKm), ...ownRows(costs, hotels)];
  return {
    rows,
    sums: sumsOf(rows),
    hotelsWithoutPrice: hotels.filter(({ planned, paid }) => !planned && !paid).length,
  };
}

/**
 * What each pays, in whole cents, and what does not divide.
 *
 * @type {(amount: Money, people: number) => { share: Money, rest: Money }}
 */
export function perPerson({ amount, currency }, people) {
  const cents = toCents(amount);
  const share = Math.floor(cents / people);
  return {
    share: { amount: share / CENTS, currency },
    rest: { amount: (cents - share * people) / CENTS, currency },
  };
}
