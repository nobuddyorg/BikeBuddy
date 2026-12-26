// A look back as others may see it: with its lines as they are known by now, and without the home unless
// the rider wants it to be there.
import { lookBackWithoutHome, withoutDatesAhead } from '../lib/lookBackForOthers.js';
import { routePointSets } from '../lib/routes.js';
import * as i18n from './i18n.js';
import { localToday } from './localToday.js';
import { rideOf } from './rideFiles.js';
import { loadMapData } from './routes.js';
import { homeShift } from './shareShift.js';
import { state } from './state.js';

/** @typedef {import('../lib/lookBack.js').LookBack} LookBack */

const linesOf = (tours) => routePointSets(tours).filter((points) => points.length > 1);

/** On a phone the lines may come only now. @param {import('../lib/lookBack.js').Part} part */
const withLines = (part) =>
  part.kind === 'ridden'
    ? { ...part, lines: linesOf(part.tourIds.map(rideOf).filter(Boolean)) }
    : part;

/**
 * Reads what is needed for it, also where the home may be: at both ends of every ride there is.
 *
 * @param {LookBack} lookBack
 * @param {{ hidesHome: boolean, radiusKm: number }} choice
 * @returns {Promise<{ lookBack: LookBack, problem: string }>} `problem`: a key of the locales, or ''
 */
export async function lookBackToPassOn(lookBack, { hidesHome, radiusKm }) {
  const isRead = await loadMapData();
  const told = withoutDatesAhead(
    { ...lookBack, parts: lookBack.parts.map(withLines) },
    localToday(),
  );
  if (!hidesHome) return { lookBack: told, problem: '' };
  return lookBackWithoutHome(told, {
    allLines: isRead
      ? state.tours.map((tour) => ({ id: tour.id, parts: routePointSets([tour]) }))
      : [{ id: '', parts: [] }],
    startWord: i18n.t('planner.start'),
    radiusKm,
    shift: homeShift(),
  });
}
