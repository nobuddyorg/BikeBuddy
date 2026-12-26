// @ts-check

import { activeDays, nightRuns, readDays, restDayIds } from './tripDays.js';

/** @typedef {import('./tripDays.js').Trip} Trip */
/** @typedef {import('./tripDays.js').Day} Day */
/** @typedef {ReturnType<typeof readDays>[number]} Reading */
/**
 * @typedef {{ kind: 'day', reading: Reading } | { kind: 'rests', dayIds: string[] }
 *   | { kind: 'night', dayId: string, end: Day['end'], nights: number, restCount: number }
 *   | { kind: 'skipped', day: Day }} Row
 */

/** Nothing to tell of it but its date. @param {Reading} reading */
const isPlainRest = ({ kind, day }) =>
  kind === 'rest' && day.title.trim() === '' && day.note.trim() === '' && !day.tourIds;

/** The nights that begin with this day; home and the end of the trip are no place to look for a hotel. @param {Trip} trip @param {Day[]} [run] @returns {Row[]} */
function nightRow(trip, run) {
  if (!run) return [];
  const [{ id, end }] = run;
  const isLast = activeDays(trip).slice(-1).includes(run[0]);
  if (end.kind === 'start' || (end.kind === 'place' && isLast)) return [];
  return [
    {
      kind: 'night',
      dayId: id,
      end,
      nights: run.length,
      restCount: restDayIds(trip, id).length,
    },
  ];
}

/**
 * The days of a trip and the nights between them, as a list shows them: a hotel once, behind the day
 * it is reached, and days of rest in a row as one, unless one of them is selected.
 *
 * @param {Trip} trip @param {{ selectedDayId: string }} selection
 * @returns {Row[]}
 */
export function tripListRows(trip, { selectedDayId }) {
  const readings = new Map(readDays(trip).map((reading) => [reading.day.id, reading]));
  const runs = new Map(nightRuns(trip).map((run) => [run[0].id, run]));
  /** @type {Row[]} */
  const rows = [];
  for (const day of trip.days) {
    const reading = readings.get(day.id);
    if (!reading) {
      rows.push({ kind: 'skipped', day });
      continue;
    }
    const last = rows.at(-1);
    const isMerged = isPlainRest(reading) && day.id !== selectedDayId;
    if (isMerged && last?.kind === 'rests') last.dayIds.push(day.id);
    else rows.push(isMerged ? { kind: 'rests', dayIds: [day.id] } : { kind: 'day', reading });
    rows.push(...nightRow(trip, runs.get(day.id)));
  }
  return rows;
}
