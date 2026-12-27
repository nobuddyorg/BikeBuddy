// @ts-check

import { activeDays } from './tripDays.js';

/** @typedef {import('./holidayTable.js').HolidayTable} HolidayTable */
/** @typedef {{ kind: 'unknown' | 'country' | 'region' | 'partly' | 'none', region?: string }} Holiday `region` is its code */
/** @typedef {{ name?: string } & import('./placeArea.js').Area} Somewhere a place, or the open end of a day */
/** @typedef {{ kind: 'country' | 'region' | 'partly', country: string, town: string }} DayHoliday `town` lies in its region */

/** @type {Holiday} */
const UNKNOWN = { kind: 'unknown' };
const MS_PER_DAY = 86_400_000;
const ONLY_IN_PARTS = '~';

/** Of the Gregorian calendar, after Meeus, Jones and Butcher. @param {number} year in milliseconds of UTC */
function easterSunday(year) {
  const inMoonCycle = year % 19;
  const century = Math.floor(year / 100);
  const inCentury = year % 100;
  const moonShift = Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3);
  const fullMoon = (19 * inMoonCycle + century - Math.floor(century / 4) - moonShift + 15) % 30;
  const leapDays = 2 * (century % 4) + 2 * Math.floor(inCentury / 4) - (inCentury % 4);
  const toSunday = (32 + leapDays - fullMoon) % 7;
  const late = Math.floor((inMoonCycle + 11 * fullMoon + 22 * toSunday) / 451);
  const daysFromFirstOfMarch = fullMoon + toSunday - 7 * late + 21;
  return Date.UTC(year, 2, 1 + daysFromFirstOfMarch);
}

/** @param {string} rule of the table, without its '~' @param {string} year @returns {string} 'YYYY-MM-DD' */
function dateOf(rule, year) {
  if (rule.startsWith('E')) {
    const day = easterSunday(Number(year)) + Number(rule.slice(1)) * MS_PER_DAY;
    return new Date(day).toISOString().slice(0, 10);
  }
  return rule.length === 'MM-DD'.length ? `${year}-${rule}` : rule;
}

/** The rule of these that falls on the date. @param {string} rules @param {string} date */
const ruleOn = (rules, date) =>
  rules
    .split(' ')
    .find((rule) => dateOf(rule.replace(ONLY_IN_PARTS, ''), date.slice(0, 4)) === date);

/**
 * Whether a day is a public holiday; 'unknown' for a country or a year the table does not have.
 *
 * `country` and `regions` are the `countryCode` and `regionCodes` of a place.
 *
 * @type {(where: { date: string, country?: string, regions?: string[] }, table: HolidayTable) => Holiday}
 */
export function holidayOn({ date, country, regions }, { from, until, countries }) {
  const known = countries[/** @type {string} */ (country)];
  if (!known || date < from || date > until) return UNKNOWN;
  if (ruleOn(known.days, date)) return { kind: 'country' };
  if (date > (known.regionsUntil ?? until)) return UNKNOWN;
  for (const [region, rules] of Object.entries(known.regions ?? {})) {
    const rule = regions?.includes(region) && ruleOn(rules, date);
    if (rule) return { kind: rule.startsWith(ONLY_IN_PARTS) ? 'partly' : 'region', region };
  }
  return { kind: 'none' };
}

/** Where the rider is on a day: a stop has the name of its place, a hotel only its own. @param {import('./tripDays.js').Trip} trip @param {string} dayId @returns {Somewhere[]} */
function placesOfDay(trip, dayId) {
  const days = activeDays(trip);
  const index = days.findIndex(({ id }) => id === dayId);
  const nightOf = (/** @type {import('./tripDays.js').Day} */ { end }) => {
    if (end.kind === 'start') return trip.start;
    return trip.stays.find(({ id }) => id === end.stayId) ?? end;
  };
  const evening = index === 0 ? trip.start : nightOf(days[index - 1]);
  // After a night ferry the morning is elsewhere.
  const morning = /** @type {Partial<import('./tripDays.js').Stay>} */ (evening).wakeUpAt;
  const { stops } = days[index];
  const visited = stops.filter(({ through }) => !through);
  // A place that is only ridden through is often named after its road, so it comes last.
  return [...visited, nightOf(days[index]), morning ?? evening, ...stops];
}

/** The farther it reaches, the more is closed. */
const REACH = ['country', 'region', 'partly'];

/**
 * The public holidays where the rider is on a day, at most one of a country, in the order in which the
 * countries come.
 *
 * @type {(day: { trip: import('./tripDays.js').Trip, dayId: string, date: string }, table: HolidayTable) => DayHoliday[]}
 */
export function holidaysOfDay({ trip, dayId, date }, table) {
  const found = placesOfDay(trip, dayId).flatMap(
    ({ countryCode: country, regionCodes: regions, name: town }) => {
      const { kind } = holidayOn({ date, country, regions }, table);
      // A region is said by a place that lies in it.
      const canBeSaid = REACH.includes(kind) && (kind === 'country' || town);
      return canBeSaid ? [/** @type {DayHoliday} */ ({ kind, country, town })] : [];
    },
  );
  const widestFirst = found.toSorted(
    (one, other) => REACH.indexOf(one.kind) - REACH.indexOf(other.kind),
  );
  return [...new Set(found.map(({ country }) => country))].map(
    (country) =>
      /** @type {DayHoliday} */ (widestFirst.find((holiday) => holiday.country === country)),
  );
}
