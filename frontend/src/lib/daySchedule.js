// @ts-check

import { kilometresAlong } from './earthDistance.js';

/** @typedef {[number, number]} LatLon */
/** @typedef {{ pointIndex: number, km: number, seconds: number }} Checkpoint the start, each stop and the end of a route */
/** @typedef {{ kind: 'ride' | 'pause' | 'visit', fromMinute: number, toMinute: number, fromKm: number, toKm: number }} Part */

const SECONDS_PER_MINUTE = 60;
const PAUSE_AFTER_SECONDS = 120 * SECONDS_PER_MINUTE;
/** A visit this long is a pause already. */
const REST_SECONDS = 15 * SECONDS_PER_MINUTE;

const minuteOf = (/** @type {number} */ seconds) => Math.round(seconds / SECONDS_PER_MINUTE);

/**
 * The day in time: minutes after midnight, past 1440 into the night. A pause falls due after two hours
 * of riding, unless a longer visit or the end comes then.
 *
 * @param {{ checkpoints: Checkpoint[], visits: number[], departMinute: number, breakMinutes: number }} day
 *   `visits` in minutes, one for each stop between the start and the end
 * @returns {{ parts: Part[], arrivals: number[] }} one arrival per checkpoint, the first is the departure;
 *   a ride goes from one stop or pause to the next
 */
export function daySchedule({ checkpoints, visits, departMinute, breakMinutes }) {
  /** @type {Part[]} */
  const parts = [];
  const pauseAfter = breakMinutes > 0 ? PAUSE_AFTER_SECONDS : Infinity;
  let now = departMinute * SECONDS_PER_MINUTE;
  let ridden = 0;

  /** @param {Part['kind']} kind @param {{ seconds: number, fromKm: number, toKm: number }} part */
  function add(kind, { seconds, fromKm, toKm }) {
    if (seconds === 0) return;
    parts.push({
      kind,
      fromMinute: minuteOf(now),
      toMinute: minuteOf(now + seconds),
      fromKm,
      toKm,
    });
    now += seconds;
  }

  /** @param {Checkpoint} from @param {Checkpoint} to */
  function ride(from, to) {
    const total = to.seconds - from.seconds;
    const kmAfter = (/** @type {number} */ seconds) =>
      from.km + (to.km - from.km) * (seconds / total);
    let done = 0;
    while (ridden + total - done > pauseAfter) {
      const stretch = pauseAfter - ridden;
      const pausedAt = kmAfter(done + stretch);
      add('ride', { seconds: stretch, fromKm: kmAfter(done), toKm: pausedAt });
      const seconds = breakMinutes * SECONDS_PER_MINUTE;
      add('pause', { seconds, fromKm: pausedAt, toKm: pausedAt });
      done += stretch;
      ridden = 0;
    }
    add('ride', { seconds: total - done, fromKm: kmAfter(done), toKm: to.km });
    ridden += total - done;
  }

  const arrivals = checkpoints.map((checkpoint, index) => {
    if (index > 0) ride(checkpoints[index - 1], checkpoint);
    const arrival = minuteOf(now);
    const seconds = (visits[index - 1] ?? 0) * SECONDS_PER_MINUTE;
    add('visit', { seconds, fromKm: checkpoint.km, toKm: checkpoint.km });
    if (seconds >= REST_SECONDS) ridden = 0;
    return arrival;
  });
  return { parts, arrivals };
}

/** How far the rider is at this minute; before and after the day at its start and end. @param {{ parts: Part[] }} schedule @param {number} minute */
export function kmAt({ parts }, minute) {
  const part = parts.find(({ toMinute }) => minute < toMinute) ?? parts.at(-1);
  if (!part) return 0;
  const { fromMinute, toMinute, fromKm, toKm } = part;
  if (minute >= toMinute) return toKm;
  return fromKm + (toKm - fromKm) * Math.max(0, (minute - fromMinute) / (toMinute - fromMinute));
}

/**
 * Finds the place on the line so many kilometres from the start: for many of them on one line.
 *
 * @param {{ points: LatLon[], checkpoints: Checkpoint[] }} route
 * @returns {(km: number) => LatLon}
 */
export function placesAlong({ points, checkpoints }) {
  const sections = checkpoints.slice(1).map((to, index) => {
    const from = checkpoints[index];
    const section = points.slice(from.pointIndex, to.pointIndex + 1);
    return { from, to, section, along: kilometresAlong(section) };
  });
  return (km) => {
    if (km < checkpoints[0].km) return points[0];
    const reached = sections.find(({ to }) => km < to.km);
    if (!reached) return points[points.length - 1];
    const { from, to, section, along } = reached;
    // The line is simplified and a little shorter than the road the kilometres are of.
    const wanted = ((km - from.km) * along[along.length - 1]) / (to.km - from.km);
    const next = along.findIndex((length) => length > wanted);
    if (next === -1) return points[to.pointIndex];
    const [start, end] = [section[next - 1], section[next]];
    const share = (wanted - along[next - 1]) / (along[next] - along[next - 1]);
    return [start[0] + (end[0] - start[0]) * share, start[1] + (end[1] - start[1]) * share];
  };
}

/** One place on the line. @param {{ points: LatLon[], checkpoints: Checkpoint[] }} route @param {number} km */
export const pointAtKm = (route, km) => placesAlong(route)(km);
