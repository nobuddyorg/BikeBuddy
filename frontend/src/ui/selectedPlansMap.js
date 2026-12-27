// The ticked plans together on the map beside the list, as the planned routes of a collection are.
import { runWithConcurrency } from '../lib/concurrency.js';
import { lineAmong } from '../lib/lineColours.js';
import { shapeIndexes } from '../lib/lineShape.js';
import * as i18n from './i18n.js';
import { clearItems, drawItems } from './collectionMap.js';
import { hideElement, mapEmptyOverlay, mapLoadErrorOverlay } from './dom.js';
import { announce, PLANS_CHANGED, TOUR_CLOSED, whenAnnounced } from './events.js';
import { selectLine } from './lineSelection.js';
import { isMapShown, whenLayoutChanges } from './map.js';
import { fetchPlan } from './plannerRequests.js';
import { whenLayersChange } from './router.js';
import {
  ALL_TOURS_PADDING_PX,
  arePlansOnMap,
  fitToPoints,
  openCardId,
  renderSelectedToursRoutes,
} from './routes.js';
import { state } from './state.js';
import { toast } from './toast.js';

const READ_CONCURRENCY = 6;
// As many as the API gives a planned route of a collection (functions/src/lib/plannedRouteResponse.js).
const MAX_OUTLINE_POINTS = 400;

/** By the id of the plan, as it was stored `updatedAt`: without points until the answer. */
const routes = new Map();
let isShown = false;
let drawnIds = [];

function itemOf(id) {
  const { name = '', distanceKm } = state.plans.find((plan) => plan.id === id) ?? {};
  return {
    id,
    name,
    ...lineAmong(state.selectedPlanIds, id),
    plan: { distanceKm, outline: routes.get(id)?.points ?? [] },
  };
}

function draw() {
  isShown = true;
  for (const overlay of [mapEmptyOverlay, mapLoadErrorOverlay]) hideElement(overlay);
  const items = [...state.selectedPlanIds]
    .map(itemOf)
    .filter(({ plan }) => plan.outline.length > 0);
  drawItems({ items, selected: '', onSelect: selectLine, onMenu: () => {} });
  const hasNew = items.some(({ id }) => !drawnIds.includes(id));
  drawnIds = items.map(({ id }) => id);
  if (!hasNew) return;
  fitToPoints(
    items.map(({ plan }) => plan.outline),
    ALL_TOURS_PADDING_PX,
  );
}

function giveMapBack() {
  isShown = false;
  drawnIds = [];
  clearItems();
  const isTaken = state.planning || openCardId() !== '' || state.openCollectionId !== '';
  if (state.user && !isTaken && isMapShown()) renderSelectedToursRoutes();
}

const isKnown = ({ id, updatedAt }) => routes.get(id)?.updatedAt === updatedAt;
const isRead = (plan) => isKnown(plan) && routes.get(plan.id).points.length > 0;

/** For the next selection. An old line would have the map fitted to it, not to the new one. */
function keepOnlyRead() {
  const readIds = new Set(state.plans.filter(isRead).map(({ id }) => id));
  for (const id of routes.keys()) if (!readIds.has(id)) routes.delete(id);
}

function update() {
  if (state.selectedPlanIds.size === 0) keepOnlyRead();
  if (arePlansOnMap()) draw();
  else if (isShown) giveMapBack();
}

async function readRoute({ id, wanted }) {
  // Else the selection has ended meanwhile.
  const isWanted = () => routes.get(id) === wanted;
  if (!isWanted()) return;
  // Without its tick it is read once it has one again.
  if (!state.selectedPlanIds.has(id)) {
    routes.delete(id);
    return;
  }
  const { answer, problem } = await fetchPlan(id);
  if (!isWanted()) return;
  if (!answer) {
    // The next tick asks again.
    routes.delete(id);
    throw new Error(problem);
  }
  const points = answer.route?.points ?? [];
  wanted.points = shapeIndexes(points, MAX_OUTLINE_POINTS).map((index) => points[index]);
}

/** One that was saved again keeps the line it had until the new one is read. */
function wantRoute({ id, updatedAt }) {
  const wanted = { updatedAt, points: routes.get(id)?.points ?? [] };
  routes.set(id, wanted);
  return { id, wanted };
}

/** Draws those that are there, and the others once they have been read. */
export async function showTickedPlans() {
  update();
  const missing = state.plans.filter(
    (plan) => state.selectedPlanIds.has(plan.id) && !isKnown(plan),
  );
  const outcomes = await runWithConcurrency({
    items: missing.map(wantRoute),
    limit: READ_CONCURRENCY,
    worker: readRoute,
  });
  if (outcomes.some(({ status }) => status === 'rejected')) {
    toast(i18n.t('toast.planOpenError'), { type: 'error' });
  }
  update();
}

export function setup() {
  whenAnnounced(PLANS_CHANGED, () => {
    if (state.plans.some((plan) => routes.has(plan.id) && !isKnown(plan))) showTickedPlans();
    else update();
  });
  whenAnnounced(TOUR_CLOSED, update);
  whenLayersChange(update);
  // The rows have their numbers only beside the map.
  whenLayoutChanges(() => announce(PLANS_CHANGED));
}
