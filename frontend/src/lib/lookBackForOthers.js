// @ts-check

import { lengthKm } from './hideHome.js';
import { linesWithoutHome } from './shareLines.js';

/** @typedef {import('./lookBack.js').LookBack} LookBack */
/** @typedef {import('./lookBack.js').Part} Part */
/** @typedef {import('./hideHome.js').Line} Line */

/**
 * The name of a day is made of its places, unless the rider gave it one. A day round from the start has none.
 *
 * @param {Part} part @param {{ hidden: string[], startWord: string }} home
 */
function withoutPlaces(part, { hidden, startWord }) {
  const isHidden = (/** @type {string} */ place) => hidden.includes(place);
  const places = part.places.every(isHidden)
    ? []
    : [...new Set(part.places.map((place) => (isHidden(place) ? startWord : place)))];
  const isNamedByPlaces = part.name === part.places.join(' – ');
  return { ...part, places, name: isNamedByPlaces ? places.join(' – ') : part.name };
}

/** A planned route is called by its two ends until the rider names it, and either may be the home. @param {Part} part */
function withoutEnds(part) {
  const ends = [part.places[0], part.places[part.places.length - 1]].join(' – ');
  return part.name === ends ? { ...part, name: '' } : part;
}

/**
 * A trip begins where the rider lives, perhaps with the street, and may end at another name for it.
 *
 * @param {LookBack} lookBack @param {{ radiusKm: number, startWord: string }} home
 */
function partsWithoutHome({ kind, parts, placesFromStart }, { radiusKm, startWord }) {
  if (kind !== 'trip') return parts.map(withoutEnds);
  const hidden = placesFromStart.filter(({ km }) => km <= radiusKm).map(({ name }) => name);
  return parts.map((part) => withoutPlaces(part, { hidden, startWord }));
}

/** Beside a line with a gap, the whole length, climb or time would tell how far away home is. @param {Part} part @param {number} visibleKm */
function visibleFigures({ kind }, visibleKm) {
  if (visibleKm === 0) return {};
  return kind === 'ridden' ? { km: visibleKm } : { plannedKm: visibleKm };
}

/** What is planned has none. @param {Part[]} parts */
const kilometresOf = (parts) => parts.reduce((sum, { figures }) => sum + (figures.km ?? 0), 0);

/**
 * For somebody else, without the home: neither its lines nor what would tell how much of them is missing,
 * nor the name of a place as near to the start of a trip, nor the ends a planned route is named by.
 *
 * @param {LookBack} lookBack
 * @param {{ allLines: Line[], startWord: string, radiusKm: number, shift: number }} home as linesWithoutHome
 *   takes it; `startWord`: in the place of that name
 * @returns {{ lookBack: LookBack, problem: string }} `problem`: why the home cannot be hidden, and the look
 *   back must not be passed on; else ''
 */
export function lookBackWithoutHome(lookBack, { allLines, startWord, ...circle }) {
  const lines = lookBack.parts
    .filter((part) => part.lines.length > 0)
    .map((part) => ({ id: part.id, parts: part.lines }));
  const { lines: shown, problem } = linesWithoutHome({ lines, allLines }, circle);
  if (problem === 'share.homeUnknown') return { lookBack, problem };

  const shownById = new Map(shown.map(({ id, parts }) => [id, parts]));
  const parts = partsWithoutHome(lookBack, { radiusKm: circle.radiusKm, startWord }).map((part) => {
    const visible = shownById.get(part.id);
    if (!visible) return part;
    return { ...part, lines: visible, figures: visibleFigures(part, lengthKm(visible)) };
  });
  const { ridden, planned } = lookBack.totals;
  const km = kilometresOf(parts);
  const totals = { ...(km > 0 && { km }), ridden, planned };
  return { lookBack: { ...lookBack, parts, totals }, problem: '' };
}

/**
 * Without the days that are still to come: they would tell when nobody is at home.
 *
 * @param {LookBack} lookBack @param {string} today 'YYYY-MM-DD' where the rider is
 * @returns {LookBack}
 */
export function withoutDatesAhead(lookBack, today) {
  if (lookBack.to < today) return lookBack;
  const parts = lookBack.parts.map((part) =>
    part.kind === 'ridden' || part.date < today ? part : { ...part, date: '' },
  );
  const dates = parts.map(({ date }) => date).filter(Boolean);
  return { ...lookBack, parts, from: dates[0] ?? '', to: dates[dates.length - 1] ?? '' };
}
