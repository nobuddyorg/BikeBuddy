import { dayColours, dayDates, dayNumbers, readDays } from '../lib/tripDays.js';
import { daySchedules, hotelArrivals, stayFits, tripLoads } from '../lib/dayTimes.js';
import { dayFigures } from '../lib/tripFigures.js';
import { dayNames } from '../lib/tripNames.js';
import { routes, trip } from './tripStore.js';

/** The rider's clock, which is that of the trip nearly everywhere in Europe. @param {string} date */
const utcOffsetOn = (date) => -new Date(`${date}T12:00`).getTimezoneOffset();

/** @typedef {ReturnType<typeof readTrip>} Known */

/** What is known of the open trip and all its days, worked out once for everything that is drawn. */
export function readTrip() {
  const [open, known] = [trip(), routes()];
  const schedules = daySchedules(open, known);
  return {
    trip: open,
    routes: known,
    readings: new Map(readDays(open).map((reading) => [reading.day.id, reading])),
    numbers: dayNumbers(open),
    dates: dayDates(open),
    names: dayNames(open),
    colours: dayColours(open),
    figures: dayFigures(open, known),
    schedules,
    arrivals: hotelArrivals(open, schedules),
    loads: tripLoads(open, { routes: known, schedules, utcOffsetOn }),
    fits: stayFits(open),
  };
}
