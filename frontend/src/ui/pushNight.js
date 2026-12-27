// Moves a night along the two routes beside it, with the kilometres of both days live.
import { formatDistance } from '../lib/format.js';
import { pushedTo, pushRange } from '../lib/nightPush.js';
import { dayNumbers } from '../lib/tripDays.js';
import * as i18n from './i18n.js';
import * as dom from './stayDom.js';
import { hideElement, showElement } from './dom.js';
import { showFound } from './foundPins.js';
import { state } from './state.js';
import { requestDayRoute } from './tripRequests.js';
import { learnRoute, routes, trip } from './tripStore.js';

const t = i18n.t;

/** @typedef {import('../lib/nightMoves.js').Night} Night */

/** @type {{ before: any, after: any, dayIds: string[] } | undefined} the two routes with their points */
let road;
/** What was asked for last, as an answer may come when another night is about to be pushed. */
let asked = {};

const daysBeside = ({ before, after }) => [before?.dayId, after?.dayId];
const routeOf = (dayId) => routes().get(dayId)?.route;

/** Whether both days have a route, and room between their stops. @param {Night} night */
export function canPush(night) {
  const [before, after] = daysBeside(night).map(routeOf);
  if (!night.at || !before || !after || before.isLine || after.isLine) return false;
  const { least, now, most } = pushRange({ before, after });
  return least < now && now < most;
}

export function hidePush() {
  asked = {};
  road = undefined;
  hideElement(dom.pushNight);
}

function showValue() {
  const { place, beforeKm, afterKm } = pushedTo(road, Number(dom.pushNightRange.value));
  const [before, after] = road.dayIds.map((dayId) => dayNumbers(trip()).get(dayId));
  const locale = i18n.intlLocale();
  const text = t('stay.pushValue', {
    before,
    after,
    beforeDistance: formatDistance(beforeKm, locale),
    afterDistance: formatDistance(afterKm, locale),
  });
  dom.pushNightValue.textContent = text;
  dom.pushNightRange.setAttribute('aria-valuetext', text);
  dom.pushNightButton.disabled = Number(dom.pushNightRange.value) === pushRange(road).now;
  showFound([place]);
}

/** The list and the map have an outline only until the day was opened. */
async function withPoints(dayId) {
  const known = routeOf(dayId);
  if (known.points) return { route: known };
  const tripId = state.openCollectionId;
  const { answer, problem } = await requestDayRoute(tripId, { dayId });
  if (!answer) return { problem };
  learnRoute(tripId, answer);
  // The API answers for the trip as it is saved, which another device may have changed.
  return answer.routeId === known.routeId ? { route: answer } : { problem: t('errors.unexpected') };
}

/** @param {Night} night one that `canPush` */
export async function startPush(night) {
  hidePush();
  const asking = asked;
  const dayIds = daysBeside(night);
  dom.hotelsStatus.textContent = t('trip.calculating');
  const [before, after] = await Promise.all(dayIds.map(withPoints));
  if (asked !== asking || !trip()) return;
  const problem = before.problem ?? after.problem ?? '';
  dom.hotelsStatus.textContent = problem;
  if (problem) return;
  road = { before: before.route, after: after.route, dayIds };
  const { least, now, most } = pushRange(road);
  Object.assign(dom.pushNightRange, { min: least, max: most, value: now });
  showValue();
  showElement(dom.pushNight);
  dom.pushNightRange.focus();
}

/** @param {{ take: (place: { lat: number, lon: number }) => void }} parts */
export function setupPush({ take }) {
  dom.pushNightRange.addEventListener('input', showValue);
  dom.pushNightButton.addEventListener('click', () =>
    take(pushedTo(road, Number(dom.pushNightRange.value)).place),
  );
}
