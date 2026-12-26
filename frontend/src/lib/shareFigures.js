// @ts-check

import { collectionTotals } from './collections.js';
import { lengthKm } from './hideHome.js';

/** @typedef {import('./collections.js').Tour} Tour */
/** @typedef {'count' | 'days' | 'distance' | 'elevationGain' | 'movingSeconds'} Kind */
/** @typedef {{ kind: Kind, value: number, total?: number }} ShareFigure `total` beside what is ridden, where routes that are only planned are on the picture too */
/** @typedef {{ tour: Tour, isPlanned?: boolean }} Shown a ride, or a planned route with what is known of it */

/** Those that are known; one tour is not counted. @returns {ShareFigure[]} */
const known = (
  /** @type {{ kind: Kind, value: number | undefined, total?: number }[]} */ figures,
) =>
  figures.flatMap(({ kind, value, total }) =>
    value === undefined || (kind === 'count' && value === 1 && !total)
      ? []
      : { kind, value, ...(total && { total }) },
  );

/** What was ridden counts, or all while nothing is. @template {{ isPlanned?: boolean }} T @param {T[]} shown */
function counted(shown) {
  const rides = shown.filter(({ isPlanned }) => !isPlanned);
  return rides.length === 0 ? shown : rides;
}

/** A trip counts all its days, not only those that are ridden. @param {ShareFigure[]} figures @param {number} days */
export const figuresOfTrip = (figures, days) => [
  ...(days > 1 ? [/** @type {ShareFigure} */ ({ kind: 'days', value: days })] : []),
  ...figures.filter(({ kind }) => kind !== 'count'),
];

/** What a picture may say of whole rides. @param {Shown[]} shown */
export function wholeFigures(shown) {
  const rides = counted(shown);
  const all = collectionTotals(shown.map(({ tour }) => tour));
  const { count, distance, elevationGain, movingSeconds } = collectionTotals(
    rides.map(({ tour }) => tour),
  );
  const isMixed = rides.length < shown.length;
  return known([
    { kind: 'count', value: count, ...(isMixed && { total: all.count }) },
    { kind: 'distance', value: distance, ...(isMixed && { total: all.distance }) },
    { kind: 'elevationGain', value: elevationGain },
    { kind: 'movingSeconds', value: movingSeconds },
  ]);
}

/** @param {{ parts: import('./hideHome.js').Line['parts'] }[]} lines */
const lengthOfLines = (lines) => lengthKm(lines.flatMap(({ parts }) => parts));

/**
 * What it may say with home hidden: only what can be measured on it. The whole distance, the climb or
 * the time would tell how much is missing, and several pictures then where home is.
 *
 * @param {(import('./hideHome.js').Line & { isPlanned?: boolean })[]} lines as hideHome answers them
 */
export function visibleFigures(lines) {
  const rides = counted(lines);
  const isMixed = rides.length < lines.length;
  return known([
    { kind: 'count', value: rides.length, ...(isMixed && { total: lines.length }) },
    {
      kind: 'distance',
      value: lengthOfLines(rides),
      ...(isMixed && { total: lengthOfLines(lines) }),
    },
  ]);
}
