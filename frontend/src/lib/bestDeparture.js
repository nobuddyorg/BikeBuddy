// @ts-check

import { rainOnRoute, wetMinutes } from './rainOnRoute.js';

/** @typedef {ReturnType<typeof import('./daySchedule.js').daySchedule>} Schedule */
/** @typedef {{ departMinute: number, wetMinutes: number, savedMinutes: number }} Departure `wetMinutes` is 0 only where all of the way is known to look dry */

const EVERY_MINUTES = 30;
/** Less than this is not worth another start. */
const WORTH_MINUTES = 30;
/** With more of the way unknown nobody can advise. */
const MOST_UNKNOWN = 0.25;
/** Nobody is sent off in the night. */
export const EARLIEST_MINUTE = 6 * 60;
const LATEST_MINUTE = 13 * 60;

/** @type {{ none: true }} */
const NONE = { none: true };

/**
 * The departure that spares the rider most of the rain, of equals the one nearest to the plan.
 *
 * @param {{
 *   departMinute: number, earliest?: number, latest?: number, latestArrival?: number,
 *   scheduleFor: (departMinute: number) => Schedule, route: any,
 *   rainAt: import('./weatherHours.js').RainAt,
 *   dangersOf?: (schedule: Schedule) => number,
 * }} day `latestArrival` is the earlier of sunset and the end of the check-in; nobody is sent into more
 *   dangers than `dangersOf` counts for the plan
 * @returns {Departure | { none: true }}
 */
export function bestDeparture({
  departMinute,
  earliest = EARLIEST_MINUTE,
  latest = LATEST_MINUTE,
  latestArrival = Infinity,
  scheduleFor,
  route,
  rainAt,
  dangersOf = () => 0,
}) {
  const rideAt = (/** @type {number} */ minute) => {
    const schedule = scheduleFor(minute);
    const arrival = schedule.arrivals[schedule.arrivals.length - 1];
    const rain = rainOnRoute({ schedule, route, rainAt });
    return { arrival, wet: wetMinutes(rain), unknown: rain.unknownMinutes };
  };
  const planned = rideAt(departMinute);
  const mostUnknown = (planned.arrival - departMinute) * MOST_UNKNOWN;
  if (planned.unknown > mostUnknown || planned.wet < WORTH_MINUTES) return NONE;

  /** @type {Departure[]} */
  const better = [];
  const first = Math.ceil(earliest / EVERY_MINUTES) * EVERY_MINUTES;
  for (let minute = first; minute <= latest; minute += EVERY_MINUTES) {
    const { arrival, wet, unknown } = rideAt(minute);
    // What nobody knows may be wet.
    const savedMinutes = planned.wet - wet - unknown;
    if (arrival > latestArrival || unknown > mostUnknown || savedMinutes < WORTH_MINUTES) continue;
    better.push({ departMinute: minute, wetMinutes: wet + unknown, savedMinutes });
  }
  if (better.length === 0) return NONE;
  const dangers = dangersOf(scheduleFor(departMinute));
  const awayFromPlan = (/** @type {Departure} */ departure) =>
    Math.abs(departure.departMinute - departMinute);
  const best = better
    .sort((a, b) => a.wetMinutes - b.wetMinutes || awayFromPlan(a) - awayFromPlan(b))
    .find((departure) => dangersOf(scheduleFor(departure.departMinute)) <= dangers);
  return best ?? NONE;
}
