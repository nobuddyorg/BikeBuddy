// @ts-check

import { collectionTotals } from './collections.js';
import { lengthKm } from './hideHome.js';

/** @typedef {import('./collections.js').Tour} Tour */
/** @typedef {'count' | 'days' | 'distance' | 'elevationGain' | 'movingSeconds'} Kind */
/** @typedef {{ kind: Kind, value: number }} ShareFigure */

/** Those that are known; one tour is not counted. @returns {ShareFigure[]} */
const known = (/** @type {{ kind: Kind, value: number | undefined }[]} */ figures) =>
  figures.flatMap(({ kind, value }) =>
    value === undefined || (kind === 'count' && value === 1) ? [] : { kind, value },
  );

/** A trip counts all its days, not only those that are ridden. @param {ShareFigure[]} figures @param {number} days */
export const figuresOfTrip = (figures, days) => [
  ...(days > 1 ? [/** @type {ShareFigure} */ ({ kind: 'days', value: days })] : []),
  ...figures.filter(({ kind }) => kind !== 'count'),
];

/** What a picture may say of whole rides. @param {Tour[]} tours */
export function wholeFigures(tours) {
  const { count, distance, elevationGain, movingSeconds } = collectionTotals(tours);
  return known([
    { kind: 'count', value: count },
    { kind: 'distance', value: distance },
    { kind: 'elevationGain', value: elevationGain },
    { kind: 'movingSeconds', value: movingSeconds },
  ]);
}

/**
 * What it may say with home hidden: only what can be measured on it. The whole distance, the climb or
 * the time would tell how much is missing, and several pictures then where home is.
 *
 * @param {import('./hideHome.js').Line[]} lines as hideHome answers them
 */
export const visibleFigures = (lines) =>
  known([
    { kind: 'count', value: lines.length },
    { kind: 'distance', value: lengthKm(lines.flatMap(({ parts }) => parts)) },
  ]);
