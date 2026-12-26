// What a screen reader hears of the open trip beside what a change says of itself: the day that was
// selected, and how long a day is now.
import { formatDistance } from '../lib/format.js';
import * as i18n from './i18n.js';
import { selectedInTrip } from './tripSelection.js';
import { say } from './tripTalk.js';

const t = i18n.t;

/** As they were calculated last. @type {Map<string, string>} */
let distances = new Map();

const distanceOf = ({ figures }, dayId) => {
  const figure = figures.get(dayId);
  return figure && !figure.isEstimate ? formatDistance(figure.distanceKm, i18n.intlLocale()) : '';
};

/** Says it once a changed day has its new route, never while routes are missing. @param {import('./tripKnown.js').Known} known */
export function sayNewDistances(known) {
  for (const [dayId, number] of known.numbers) {
    const distance = distanceOf(known, dayId);
    if (distance === '') continue;
    const before = distances.get(dayId);
    distances.set(dayId, distance);
    if (before && before !== distance) say(t('trip.dayIsNow', { number, distance }));
  }
}

/** @param {import('./tripKnown.js').Known} known */
export function saySelectedDay(known) {
  const { dayId, stayId, stopId } = selectedInTrip();
  const distance = distanceOf(known, dayId);
  if (stayId || stopId || !distance) return;
  say(
    t('trip.daySelected', {
      number: known.numbers.get(dayId),
      name: known.names.get(dayId),
      distance,
    }),
  );
}

/** For the panel that closes. */
export function forgetNews() {
  distances = new Map();
}
