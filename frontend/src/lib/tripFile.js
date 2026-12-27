// @ts-check

import { heightsAlong } from './lineHeights.js';
import { plannedLines } from './tripCostLines.js';
import { routedDays } from './tripDays.js';
import { MAX_ROUTE_DAYS } from './tripLimits.js';
import { without } from './tripParts.js';
import { ROAD_FIELDS } from './tripRoadOperations.js';
import { areLines, isTripShape } from './tripShape.js';
import { lineWithoutHome, tripWithoutHome } from './tripWithoutHome.js';

/** @typedef {Record<string, any>} Trip as the API has it */
/** @typedef {{ lineId: string, points: [number, number][], heights: number[] }} Line as the API stores it */

const FORMAT = 'bikebuddy-trip';
// An app from before the list and the costs refuses a file with them, and says that it is too old.
const VERSION = 2;
const READABLE_VERSIONS = [1, VERSION];
// Room for a line of 5,000 points on each of them.
const MAX_CHARACTERS = 10_000_000;
/** Of a file that does not say from where. */
const NOWHERE = { name: '', lat: 0, lon: 0 };

/** @typedef {{ notes: boolean, prices: boolean, contacts: boolean }} Include `contacts`: phone numbers and links */

/** The fields of a trip that make sense to someone else. @param {Trip} trip @param {Include} include */
function shared(trip, { notes, prices, contacts }) {
  const { name, description, startDate, start, defaults, days, stays, ideas, list, costs } = trip;
  const noted = (/** @type {object} */ item) => (notes ? item : { ...item, note: '' });
  const ownFields = Object.entries({
    bookedFrom: false,
    bookedNights: false,
    price: prices,
    phone: contacts,
    website: contacts,
  })
    .filter(([, isIncluded]) => !isIncluded)
    .map(([field]) => field);
  return {
    kind: 'trip',
    name,
    description: notes ? description : '',
    ...(startDate && { startDate }),
    start,
    defaults,
    // Whoever gets the file has ridden nothing of it yet.
    days: days.map((/** @type {object} */ day) => without(noted(day), ROAD_FIELDS)),
    // Whoever gets the file has booked nothing.
    stays: stays.map((/** @type {object} */ stay) => ({
      ...without(noted(stay), ownFields),
      status: 'idea',
    })),
    ideas: ideas.map(noted),
    ...(notes &&
      list && { list: list.map((/** @type {object} */ item) => without(item, ['done'])) }),
    ...(prices && costs && { costs: { ...costs, lines: plannedLines(costs.lines) } }),
  };
}

/**
 * A trip as a file for another rider. Bookings, papers and what was paid are never in it; notes and
 * the list, prices, phone numbers, links and the home only if the rider wants them to be.
 *
 * @param {Trip} trip
 * @param {{
 *   routes: Map<string, import('./lineHeights.js').Line>, include: Include,
 *   hiding?: import('./tripWithoutHome.js').Hiding,
 * }} choice `routes` by day, for the days that keep a line exactly; without `hiding` the home is in it
 * @returns {{ text: string, hiddenCount: number, missingDayIds: string[] }} `hiddenCount` of stops,
 *   stays, ideas and lines left out because they are near home; `missingDayIds` whose line is not
 *   loaded, and which therefore are ordinary days in the file
 */
export function tripToFile(trip, { routes, include, hiding }) {
  const lined = trip.days.filter((/** @type {any} */ { lineId }) => lineId);
  const missingDayIds = lined.flatMap(({ id }) => (routes.has(id) ? [] : [id]));
  const lines = lined.flatMap(({ id, lineId }) => {
    const route = routes.get(id);
    return route ? [{ lineId, points: route.points, heights: heightsAlong(route) }] : [];
  });
  const seen = hiding && { ...hiding, homes: [trip.start, ...hiding.homes] };
  const shownLines = seen ? lines.flatMap((line) => lineWithoutHome(line, seen)) : lines;
  const { trip: shown, hiddenCount } = seen
    ? tripWithoutHome(shared(trip, include), seen)
    : { trip: shared(trip, include), hiddenCount: 0 };
  const lineIds = shownLines.map(({ lineId }) => lineId);
  const days = shown.days.map((/** @type {any} */ day) =>
    lineIds.includes(day.lineId) ? day : without(day, ['lineId']),
  );
  return {
    text: JSON.stringify({
      format: FORMAT,
      version: VERSION,
      trip: { ...shown, days },
      lines: shownLines,
    }),
    hiddenCount: hiddenCount + lines.length - shownLines.length,
    missingDayIds,
  };
}

/** @param {string} text @returns {any} */
function parsed(text) {
  try {
    return JSON.parse(text) ?? {};
  } catch {
    return {};
  }
}

/** The first place a trip names, but for its start. @param {Trip} trip */
function firstPlace({ days, stays }) {
  const place = days
    .flatMap((/** @type {any} */ { stops, end }) => [
      ...stops,
      stays.find((/** @type {any} */ { id }) => id === end.stayId) ?? end,
    ])
    .find((/** @type {any} */ { lat }) => lat !== undefined);
  return place && { name: place.name, lat: place.lat, lon: place.lon };
}

/** Each day that keeps a line has it here, and there is no other. @param {Trip} trip @param {Line[]} lines */
function fitTogether({ days }, lines) {
  const wanted = days.flatMap((/** @type {any} */ { lineId }) => lineId ?? []);
  const held = lines.map(({ lineId }) => lineId);
  return wanted.every((id) => held.includes(id)) && held.every((id) => wanted.includes(id));
}

/** The trip and its lines with ids of their own. @param {Trip} trip @param {Line[]} lines @param {() => string} newId */
function renewed(trip, lines, newId) {
  /** @type {Map<string, string>} */
  const ids = new Map();
  const fresh = (/** @type {string} */ id) => {
    const known = ids.get(id) ?? newId();
    ids.set(id, known);
    return known;
  };
  const stopsOf = (/** @type {any} */ { stops }) =>
    stops.map((/** @type {any} */ stop) => ({ ...stop, id: fresh(stop.id) }));
  const days = trip.days.map((/** @type {any} */ day) => ({
    ...day,
    id: fresh(day.id),
    stops: stopsOf(day),
    ...(day.planB && { planB: { ...day.planB, stops: stopsOf(day.planB) } }),
    end: day.end.stayId ? { ...day.end, stayId: fresh(day.end.stayId) } : day.end,
    ...(day.lineId && { lineId: fresh(day.lineId) }),
  }));
  const stays = trip.stays.map((/** @type {any} */ stay) => ({
    ...stay,
    id: fresh(stay.id),
    ...(stay.alternativeTo && { alternativeTo: fresh(stay.alternativeTo) }),
  }));
  const renamed = (/** @type {any} */ part) => ({ ...part, id: fresh(part.id) });
  const { ideas, list, costs, papers } = trip;
  const helpers = {
    ...(list && { list: list.map(renamed) }),
    ...(costs && { costs: { ...costs, lines: costs.lines.map(renamed) } }),
    ...(papers && { papers: papers.map(renamed) }),
  };
  return {
    trip: { ...trip, days, stays, ideas: ideas.map(renamed), ...helpers },
    lines: lines.map((line) => ({ ...line, lineId: fresh(line.lineId) })),
  };
}

/**
 * Reads the file of another rider. It passes the checks of the API and gets ids of its own, so it is
 * a new trip, also for whoever wrote it.
 *
 * @param {string} text
 * @param {{ newId: () => string }} context
 * @returns {{ trip: Trip, lines: Line[], needsStart: boolean }
 *   | { refused: 'tooLarge' | 'noTripFile' | 'newerVersion' | 'invalid' | 'noPlace' | 'tooManyDays' }} `needsStart`: the file
 *   does not say from where, so the trip starts at its first place until the rider does
 */
export function tripFromFile(text, { newId }) {
  if (text.length > MAX_CHARACTERS) return { refused: 'tooLarge' };
  const { format, version, trip, lines, ...others } = parsed(text);
  if (format !== FORMAT) return { refused: 'noTripFile' };
  if (Number.isInteger(version) && version > VERSION) return { refused: 'newerVersion' };
  const read = { calendarSequence: 0, start: NOWHERE, ...trip };
  const isValid =
    READABLE_VERSIONS.includes(version) &&
    Object.keys(others).length === 0 &&
    isTripShape(read) &&
    areLines(lines) &&
    fitTogether(read, lines);
  if (!isValid) return { refused: 'invalid' };
  const needsStart = read.start === NOWHERE;
  const start = needsStart ? firstPlace(read) : read.start;
  if (!start) return { refused: 'noPlace' };
  const started = { ...read, start };
  if (routedDays(/** @type {any} */ (started)).length > MAX_ROUTE_DAYS)
    return { refused: 'tooManyDays' };
  return { ...renewed(started, lines, newId), needsStart };
}
