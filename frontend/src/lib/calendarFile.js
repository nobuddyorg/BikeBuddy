// @ts-check

import { addDays } from './localDates.js';
import { dayNames, endPlace } from './tripNames.js';

/** @typedef {import('./tripNames.js').Trip} Trip */
/** @typedef {import('./tripNames.js').Day} Day */
/** @typedef {{ uid: string, lines: string[] }} Entry what the device keeps of it until the next export */
/** @typedef {{ stayId: string, arrives: string, nights: number }} Run nights in a row at one stay */

const MINUTES_PER_DAY = 1440;
// Bytes in UTF-8, without the line break (RFC 5545, 3.1).
const MAX_LINE_BYTES = 75;
const LINE_BREAK = '\r\n';
const FOLD = `${LINE_BREAK} `;

const encoder = new TextEncoder();

/** A character is never cut in two. @param {string} line */
function folded(line) {
  let bytes = 0;
  let text = '';
  for (const character of line) {
    const { length } = encoder.encode(character);
    if (bytes + length > MAX_LINE_BYTES) {
      text += FOLD;
      bytes = 1;
    }
    text += character;
    bytes += length;
  }
  return text;
}

/** No text can start a line of its own. @param {string} name @param {string} value */
const property = (name, value) => `${name}:${value.replace(/\p{Cc}/gu, '')}`;
/** @param {string} name @param {string} text none for no text */
const textProperty = (name, text) =>
  text ? [property(name, text.replace(/[\\;,]/g, '\\$&').replace(/\r\n|[\r\n]/g, '\\n'))] : [];

const compactDate = (/** @type {string} */ date) => date.replaceAll('-', '');
const twoDigits = (/** @type {number} */ number) => String(number).padStart(2, '0');
const clock = (/** @type {number} */ minute, separator = '') =>
  [Math.floor(minute / 60) % 24, minute % 60].map(twoDigits).join(separator);

/** Local time wherever the calendar is, as the rider's day is. @param {string} date @param {number} minute may be past midnight */
const localTime = (date, minute) =>
  `${compactDate(addDays(date, Math.floor(minute / MINUTES_PER_DAY)))}T${clock(minute)}00`;

/** @param {string} from @param {number} days @returns {string[]} */
const wholeDays = (from, days) => [
  property('DTSTART;VALUE=DATE', compactDate(from)),
  property('DTEND;VALUE=DATE', compactDate(addDays(from, days))),
];

/**
 * @typedef {{
 *   dayIds: string[], numbers: Map<string, number>, dates: Map<string, string>, runs: Run[],
 *   distances: Map<string, number>, arrivals: Map<string, number[]>,
 *   dayLabel: (number: number) => string, distanceLabel: (km: number) => string,
 * }} Plan `dayIds` of the days with a route; `distances` and `arrivals` of those that are calculated
 */

/** @param {Trip} trip @param {Plan} plan @returns {(day: Day) => Entry} */
function rideEntry(trip, { numbers, dates, distances, arrivals, dayLabel, distanceLabel }) {
  const names = dayNames(trip);
  return ({ id, stops, end }) => {
    const date = String(dates.get(id));
    const km = distances.get(id);
    const times = arrivals.get(id);
    const distance = km === undefined ? '' : `, ${distanceLabel(km)}`;
    // The first is the start of the day.
    const visits = stops.flatMap(({ name, through }, index) =>
      through || !name ? [] : [times ? `${clock(times[index + 1], ':')} ${name}` : name],
    );
    return {
      uid: `${id}@trip`,
      lines: [
        ...(times
          ? [
              property('DTSTART', localTime(date, times[0])),
              property('DTEND', localTime(date, times[times.length - 1])),
            ]
          : wholeDays(date, 1)),
        ...textProperty(
          'SUMMARY',
          `${dayLabel(Number(numbers.get(id)))}: ${names.get(id)}${distance}`,
        ),
        ...textProperty('LOCATION', endPlace(trip, end)?.name ?? ''),
        ...textProperty('DESCRIPTION', visits.join('\n')),
      ],
    };
  };
}

/** @param {Trip} trip @returns {(run: Run, index: number, runs: Run[]) => Entry} */
const nightsEntry =
  (trip) =>
  ({ stayId, arrives, nights }, index, runs) => {
    const stay = /** @type {import('./tripNames.js').Stay} */ (
      trip.stays.find(({ id }) => id === stayId)
    );
    const { name, address, phone, website } = stay;
    const time = runs.slice(0, index + 1).filter((run) => run.stayId === stayId).length;
    return {
      uid: `${stayId}-${time}@trip`,
      lines: [
        ...wholeDays(arrives, nights),
        // Does not make the rider busy for days.
        'TRANSP:TRANSPARENT',
        ...textProperty('SUMMARY', name || address),
        ...textProperty('LOCATION', address || name),
        ...textProperty('DESCRIPTION', [phone, website].filter(Boolean).join('\n')),
        ...(website ? [property('URL', website)] : []),
      ],
    };
  };

/**
 * The days and nights of a trip for a calendar app, as local times without a time zone.
 *
 * @param {Trip & { calendarSequence: number }} trip
 * @param {Plan & { stamp: string, previous: Entry[] }} plan `stamp` is now in UTC, `previous` the
 *   entries this device exported last
 * @returns {{ calendar: string, entries: Entry[], calendarSequence: number } | { refused: 'noDate' }}
 *   `entries` to keep, `calendarSequence` for the trip: higher unless nothing has changed since
 */
export function tripToCalendar(trip, { stamp, previous, ...plan }) {
  if (plan.dates.size === 0) return { refused: 'noDate' };
  const entries = [
    ...trip.days.filter(({ id }) => plan.dayIds.includes(id)).map(rideEntry(trip, plan)),
    ...plan.runs.map(nightsEntry(trip)),
  ];
  const isSame = JSON.stringify(entries) === JSON.stringify(previous);
  const calendarSequence = trip.calendarSequence + (isSame ? 0 : 1);
  const gone = previous.filter(({ uid }) => !entries.some((entry) => entry.uid === uid));
  const event = (/** @type {Entry} */ { uid, lines }, /** @type {string} */ status) => [
    'BEGIN:VEVENT',
    property('UID', uid),
    property('DTSTAMP', stamp.replace(/[-:]|\.\d+/g, '')),
    property('SEQUENCE', String(calendarSequence)),
    `STATUS:${status}`,
    ...lines,
    'END:VEVENT',
  ];
  const calendar = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BikeBuddy//Trip//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...textProperty('X-WR-CALNAME', trip.name),
    ...entries.flatMap((entry) => event(entry, 'CONFIRMED')),
    ...gone.flatMap((entry) => event(entry, 'CANCELLED')),
    'END:VCALENDAR',
  ];
  return {
    calendar: calendar.map((line) => folded(line) + LINE_BREAK).join(''),
    entries,
    calendarSequence,
  };
}
