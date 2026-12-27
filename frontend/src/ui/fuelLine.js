// How far the tank lasts: in the opened day with its heights, on the map, and in "Worth a look", each
// with the way to a station.
import { dayHills } from '../lib/hills.js';
import { fuelEnds, lastingDays } from '../lib/fuelRange.js';
import * as i18n from './i18n.js';
import { createIcon, createTextSpan } from './dom.js';
import { createHills } from './hills.js';
import { localToday } from './localToday.js';
import { createGroup, createParagraph, createTextAction } from './tripElements.js';
import { openPlacesOnTheWay } from './tripScreens.js';
import { helperWords } from './tripSentences.js';
import { routes, trip } from './tripStore.js';

const t = i18n.t;

/** @typedef {import('./tripKnown.js').Known} Known */

/** @param {{ hills: string, endsAt: number }} drawing `endsAt` as a share of the day */
function createHeights({ hills, endsAt }) {
  // For the eye only: the sentence says the same.
  const box = createGroup({ className: 'trip-fuel-hills' }, [createHills(hills)]);
  box.dataset.testid = 'trip-fuel-hills';
  box.style.setProperty('--ends-at', `${(endsAt * 100).toFixed(1)}%`);
  return box;
}

function createFuelEnd({ dayId, text, hills, endsAt, countsFerry }) {
  const note = createGroup({ className: 'trip-fuel' }, [
    createGroup({ className: 'trip-fuel-text' }, [createIcon('fuel'), createTextSpan('', text)]),
    ...(countsFerry ? [createTextSpan('', t('fuel.countsFerry'))] : []),
    ...(hills ? [createHeights({ hills, endsAt })] : []),
    createTextAction({ action: 'find-fuel', ids: { dayId }, label: t('trip.hintDo.findFuel') }),
  ]);
  note.dataset.testid = 'trip-fuel-ends';
  return note;
}

const lasts = {
  key: 'fuel-lasts',
  create: () => createParagraph({ className: 'trip-day-notes', text: t('fuel.lasts') }),
};

/** For the opened day. @type {typeof import('./tripDayWeather.js').weatherNotes} */
export function fuelNotes({ day: { id: dayId } }, { trip: open, routes: known }) {
  const end = fuelEnds(open, known).get(dayId);
  if (!end) return lastingDays(open, known).has(dayId) ? [lasts] : [];
  const { route } = known.get(dayId);
  const look = {
    dayId,
    text: helperWords().fuelEnds(end.km),
    hills: dayHills(route),
    endsAt: end.km / route.distanceKm,
    countsFerry: end.countsFerry,
  };
  return [{ key: 'fuel-ends', look, create: () => createFuelEnd(look) }];
}

/** Where that is on the map, for an opened day. @param {{ id: string }} day @returns {object[]} as tripPins.js draws them, at most one */
export const fuelPins = ({ id: dayId }) =>
  [fuelEnds(trip(), routes()).get(dayId)].filter(Boolean).map(({ km, place }) => ({
    kind: 'fuel',
    name: helperWords().fuelEnds(km),
    place,
    content: [createIcon('fuel')],
    onTap: () => openPlacesOnTheWay({ dayId, kind: 'fuel' }),
  }));

/**
 * At most one, for the first day still to come on which the tank does not last.
 *
 * @param {Known} known @returns {import('../lib/tripHints.js').Hint[]} `{ kind: 'fuelGap', dayId,
 *   dialog: 'findFuel', values: { distanceKm } }`
 */
export function fuelHints({ trip: open, routes: known, dates }) {
  const today = localToday();
  return [...fuelEnds(open, known).values()]
    .filter(({ dayId }) => (dates.get(dayId) ?? today) >= today)
    .slice(0, 1)
    .map(({ dayId, km }) => ({
      kind: 'fuelGap',
      dayId,
      dialog: 'findFuel',
      values: { distanceKm: km },
    }));
}
