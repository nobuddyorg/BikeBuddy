// @ts-check

import { hoursAt } from './weatherHours.js';
import { stepsOf } from './wayInTime.js';

/** @typedef {import('./weatherHours.js').RainAt} RainAt */
/** @typedef {import('./wayInTime.js').Way} Way */
/** @typedef {{ fromMinute: number, toMinute: number, fromKm: number, toKm: number }} Spell */
/** @typedef {{ spells: Spell[], unknownMinutes: number }} Rain what is unknown is in no spell, and is not dry either */

/** The hourly values are sure enough of rain to doubt a dry picture. */
const SURELY_WET_MM = 0.5;

const lasting = (/** @type {{ fromMinute: number, toMinute: number }[]} */ spans) =>
  spans.reduce((sum, { fromMinute, toMinute }) => sum + toMinute - fromMinute, 0);

/** @param {Rain} rain */
export const wetMinutes = ({ spells }) => lasting(spells);

/**
 * When and where the rider rides into rain, stops and pauses included.
 *
 * @param {Way & { rainAt: RainAt, stepMinutes?: number }} way
 * @returns {Rain}
 */
export function rainOnRoute({ rainAt, ...way }) {
  /** @type {Spell[]} */
  const spells = [];
  const unknown = [];
  for (const { place, ...step } of stepsOf(way)) {
    const rain = rainAt(place, step.fromMinute);
    if (rain === 'unknown') unknown.push(step);
    if (rain !== true) continue;
    const last = spells.at(-1);
    if (last?.toMinute === step.fromMinute) {
      last.toMinute = step.toMinute;
      last.toKm = step.toKm;
    } else spells.push(step);
  }
  return { spells, unknownMinutes: lasting(unknown) };
}

/**
 * Out of two forecasts the careful one: wet where one of them has rain. What only one of them knows is
 * taken from it.
 *
 * @param {RainAt} one @param {RainAt} other @returns {RainAt}
 */
export const rainInEither = (one, other) => (place, minute) => {
  const answers = [one(place, minute), other(place, minute)];
  if (answers.includes(true)) return true;
  return answers.includes(false) ? false : 'unknown';
};

/**
 * A picture of several hours does not say in which of them it rains. Where the hourly values have rain in
 * one of these hours, they do.
 *
 * @param {{ rainAt: RainAt, spanAt: (minute: number) => { fromMinute: number, toMinute: number } }} seen
 *   out of the pictures, `spanAt` answers what the one of a minute sums up
 * @param {RainAt} byHours
 * @returns {RainAt}
 */
export const rainByTheHour =
  ({ rainAt, spanAt }, byHours) =>
  (place, minute) => {
    const rain = rainAt(place, minute);
    if (rain !== true) return rain;
    const { fromMinute, toMinute } = spanAt(minute);
    for (let hour = fromMinute; hour < toMinute; hour += 60) {
      if (byHours(place, hour) === true) return byHours(place, minute);
    }
    return true;
  };

/**
 * Whether the rain map leaves the rider dry somewhere the hourly values have rain.
 *
 * @param {Way & { rainAt: RainAt, forecast: import('./weatherHours.js').Forecast, date: string }} way
 *   `rainAt` out of the pictures
 */
export const forecastsDisagree = ({ rainAt, forecast, date, ...way }) =>
  stepsOf(way).some(({ place, fromMinute: minute }) => {
    if (rainAt(place, minute) !== false) return false;
    const { rainMm = 0 } = /** @type {{ rainMm?: number }} */ (
      hoursAt({ forecast, place, date, minute })
    );
    return rainMm >= SURELY_WET_MM;
  });
