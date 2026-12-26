// @ts-check

import { stayIdOf } from './tripDays.js';
import { changed, changedAt, goneIf, hasId, holdsId, without, withoutId } from './tripParts.js';

/** @typedef {import('./tripParts.js').Trip} Trip */
/** @typedef {import('./tripParts.js').Day} Day */
/** @typedef {import('./tripParts.js').Rule} Rule */
/** @typedef {import('./tripDays.js').Stay} Stay */
/** @typedef {import('./tripDays.js').End} End */

/** Also of skipped days, which come back with their hotel. @param {Trip} trip */
const sleptAt = ({ days }) => new Set(days.map(stayIdOf));

/** Where the days end now of each stay nobody sleeps at any more. @param {Trip} before @param {Trip} after */
function replacements(before, after) {
  const slept = sleptAt(after);
  const nights = new Map(after.days.map((day) => [day.id, stayIdOf(day)]));
  const left = before.days.filter((day) => stayIdOf(day) && !slept.has(stayIdOf(day)));
  return new Map(left.map((day) => [stayIdOf(day), nights.get(day.id)]));
}

/** @param {Stay} stay @param {string} [mainId] the stay it is an alternative to @returns {Stay} */
const asAlternative = (stay, mainId) =>
  mainId ? { ...stay, alternativeTo: mainId } : without(stay, ['alternativeTo']);

/**
 * What a change of the nights means for the stays: a booking nobody needs is still to cancel, an idea
 * becomes an alternative to what took its place, and one that is slept at again counts again.
 * An alternative names a stay that is none itself.
 *
 * @param {Trip} before @param {Trip} after @returns {Trip}
 */
function settled(before, after) {
  const [sleptBefore, slept] = [sleptAt(before), sleptAt(after)];
  const insteadOf = replacements(before, after);
  const mainOf = (/** @type {string | undefined} */ stayId) => {
    const main = insteadOf.get(String(stayId)) || stayId;
    if (slept.has(String(main))) return main;
    return after.stays.find(({ id }) => id === main)?.alternativeTo ?? main;
  };
  /** @param {Stay} stay @returns {Stay} */
  const settle = (stay) => {
    const { id, status, alternativeTo } = stay;
    if (slept.has(id)) {
      const isBack = status === 'toCancel' && !sleptBefore.has(id);
      return asAlternative(isBack ? { ...stay, status: 'booked' } : stay);
    }
    const isLeft = sleptBefore.has(id);
    if (isLeft && status === 'booked') return { ...stay, status: 'toCancel' };
    const main = isLeft && status === 'idea' ? insteadOf.get(id) : mainOf(alternativeTo);
    return asAlternative(stay, main !== id && hasId(after.stays, String(main)) ? main : undefined);
  };
  return { ...after, stays: after.stays.map(settle) };
}

/** @param {Rule['change']} change @returns {Rule['change']} */
export const settling = (change) => (trip, operation) => settled(trip, change(trip, operation));

/** @param {Trip} trip @param {Stay[]} stays @returns {Trip} */
export const withStays = (trip, stays) => ({
  ...trip,
  stays: [...trip.stays, ...stays.filter(({ id }) => !holdsId(trip, id))],
});

/** Whether a night would be at a stay that is gone. @param {Trip} trip @param {End[]} ends */
export const stayGone = ({ stays }, ends) =>
  goneIf(ends.some(({ kind, stayId }) => kind === 'stay' && !hasId(stays, String(stayId))));

/** @param {Stay | undefined} stay */
export const listed = (stay) => (stay ? [stay] : []);

/** @type {Rule} */
const setNight = {
  obstacle: (trip, { dayIds, end, stay }) =>
    goneIf(!dayIds.some((/** @type {string} */ id) => hasId(trip.days, id))) ||
    stayGone(withStays(trip, listed(stay)), [end]),
  change: settling((trip, { dayIds, end, stay }) => ({
    ...withStays(trip, listed(stay)),
    days: trip.days.map((day) => (dayIds.includes(day.id) ? { ...day, end } : day)),
  })),
};

/** Another device may have taken back one half of a booking: the API stores none without both. @param {Stay} stay */
const withWholeBooking = (stay) =>
  stay.bookedFrom && stay.bookedNights ? stay : without(stay, ['bookedFrom', 'bookedNights']);

/** An alternative to one is one to what that is an alternative to; to itself means to none. @param {Trip} trip @param {{ stayId: string, changes?: any }} operation */
function withMainStay({ stays }, { stayId, changes }) {
  if (!changes?.alternativeTo) return changes;
  const chosen = stays.find(({ id }) => id === changes.alternativeTo);
  return { ...changes, alternativeTo: chosen?.alternativeTo ?? chosen?.id ?? stayId };
}

/** @type {Record<string, Rule>} */
export const STAY_OPERATIONS = {
  /** `{ dayIds, end, stay }`, the stay where it may be new */
  setNight,

  /** `{ stay }` */
  addStay: { change: settling((trip, { stay }) => withStays(trip, [stay])) },

  /** `{ stayId, changes, unset }` */
  changeStay: {
    obstacle: ({ stays }, { stayId }) => goneIf(!hasId(stays, stayId)),
    change: settling((trip, operation) => {
      const change = { ...operation, changes: withMainStay(trip, operation) };
      return {
        ...trip,
        stays: changedAt(trip.stays, operation.stayId, (stay) =>
          withWholeBooking(changed(stay, change)),
        ),
      };
    }),
  },

  /** `{ stayId }` */
  removeStay: {
    obstacle: (trip, { stayId }) => (sleptAt(trip).has(stayId) ? 'sleptAt' : ''),
    change: settling((trip, { stayId }) => ({ ...trip, stays: withoutId(trip.stays, stayId) })),
  },

  /** `{ stayId, insteadOf }` */
  chooseAlternative: {
    obstacle: ({ stays }, { stayId, insteadOf }) =>
      goneIf(!hasId(stays, stayId) || !hasId(stays, insteadOf)),
    change: settling((trip, { stayId, insteadOf }) => ({
      ...trip,
      days: trip.days.map((day) =>
        stayIdOf(day) === insteadOf ? { ...day, end: { kind: 'stay', stayId } } : day,
      ),
    })),
  },
};
