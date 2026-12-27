// The card of a saved plan, over the map beside its list: what it is and where it leads. Changing it
// is the planner's, which is all a phone needs.
import { collapseMap } from './mapExpand.js';
import { isMenuSheet } from './menuSheet.js';
import { exitSelectMode } from './selectMode.js';
import { formatDate, formatDistance, formatDuration } from '../lib/format.js';
import { planSummary } from '../lib/plans.js';
import * as i18n from './i18n.js';
import * as dom from './dom.js';
import { collectShownPlanButton } from './collectionDom.js';
import { announce, PLANS_CHANGED, TOUR_CLOSED, whenAnnounced } from './events.js';
import { isMobileLayout, listFollowsMap, refreshMapSize, whenLayoutChanges } from './map.js';
import { openModalCount } from './modal.js';
import { loadPlans } from './planData.js';
import { planGpx } from './planAsRide.js';
import { setupPlanCardMenu } from './planCardMenu.js';
import { openPlan } from './plannerEntry.js';
import { fetchPlan } from './plannerRequests.js';
import { openLayers, pushLayer, releaseLayer, whenLayersChange } from './router.js';
import { redrawSelectedToursInPlace, renderSelectedToursRoutes, showCardOnMap } from './routes.js';
import { saveFile } from './saveFile.js';
import { showTab } from './sidebarTabs.js';
import { state } from './state.js';
import { toast } from './toast.js';
import { closeDetailPanel } from './tourPanel.js';

const t = i18n.t;

const NO_PLAN = { id: '', points: [] };

// As stored, with its stops and its route, once that has been read.
let shownPlan = { name: '', route: null };

function renderCard({ name, updatedAt, places, distanceKm, durationSeconds }) {
  const locale = i18n.intlLocale();
  dom.planCardName.textContent = name;
  const changed = t('plans.changed', { date: formatDate(updatedAt, locale) });
  dom.planCardState.textContent = `${t('collection.rowPlanned')} · ${changed}`;
  dom.planCardPlaces.textContent = places.join(' – ');
  // One saved while no route was found has none.
  dom.setVisible(dom.planCardFigures, distanceKm !== undefined);
  dom.planCardDistance.textContent = formatDistance(distanceKm, locale);
  dom.planCardDuration.textContent = formatDuration(durationSeconds, locale);
}

function showStored(planId, stored) {
  shownPlan = stored;
  const points = stored.route?.points ?? [];
  state.openPlan = { id: planId, points };
  collectShownPlanButton.dataset.planId = planId;
  dom.planCardDownloadButton.disabled = points.length === 0;
  dom.planCardMarkDoneButton.disabled = points.length === 0;
  dom.planCardMenuButton.disabled = !stored.id;
  showCardOnMap();
}

function showCard(plan) {
  const wasOpen = state.openPlan.id !== '';
  renderCard(plan);
  dom.showElement(dom.planCard);
  for (const overlay of [dom.mapEmptyOverlay, dom.mapLoadErrorOverlay]) dom.hideElement(overlay);
  showStored(plan.id, { name: plan.name, route: null });
  announce(PLANS_CHANGED);
  dom.planCardName.focus();
  if (!wasOpen) pushLayer(closePlanCard);
  refreshMapSize();
}

/** Closes the card where it shows that plan already, as pressing its row again does. @param {string} planId */
export async function openPlanCard(planId) {
  if (state.openPlan.id === planId) {
    closePlanCard();
    return;
  }
  const plan = state.plans.find(({ id }) => id === planId);
  if (!plan) return;
  if (state.selectedTourId) closeDetailPanel();
  if (state.sidebarTab !== 'planned') showTab('planned');
  showCard(plan);
  const { answer, status, problem } = await fetchPlan(planId);
  if (state.openPlan.id !== planId) return;
  if (answer) {
    renderCard(planSummary(answer));
    showStored(planId, answer);
    return;
  }
  toast(status === 404 ? problem : t('toast.planOpenError'), { type: 'error' });
  // Deleted on another device: the list read anew closes the card.
  if (status === 404) await loadPlans();
}

export function closePlanCard() {
  const { id } = state.openPlan;
  if (id === '') return;
  const focusWasInCard = dom.planCard.contains(document.activeElement);
  dom.hideElement(dom.planCard);
  state.openPlan = NO_PLAN;
  releaseLayer(closePlanCard);
  announce(PLANS_CHANGED);
  refreshMapSize();
  // Else the map is somebody else's by now, or nobody's.
  if (!state.user || state.planning || state.selectedTourId) return;
  // The list of plans has no button that fits the map to all tours again.
  if (listFollowsMap()) redrawSelectedToursInPlace();
  else renderSelectedToursRoutes();
  if (focusWasInCard) dom.focusTourRow(id);
  announce(TOUR_CLOSED);
}

// A menu, a selection and the large map, which brings the card back.
const leavesCard = (layer) =>
  isMenuSheet(layer) || layer === exitSelectMode || layer === collapseMap;

// Whatever else opens over the lists, the planner or a tour, takes the card's place.
function makeWay() {
  const layers = openLayers().filter((layer) => !leavesCard(layer));
  const above = layers.length - 1 - layers.indexOf(closePlanCard) - openModalCount();
  if (above > 0) closePlanCard();
}

export function setup() {
  dom.closePlanCardButton.addEventListener('click', closePlanCard);
  dom.planCardEditButton.addEventListener('click', () => openPlan(state.openPlan.id));
  dom.planCardDownloadButton.addEventListener('click', () => saveFile(planGpx(shownPlan)));
  setupPlanCardMenu({ plan: () => shownPlan, close: closePlanCard });
  dom.showAllButton.addEventListener('click', closePlanCard);
  whenLayersChange(makeWay);
  whenLayoutChanges(() => isMobileLayout() && closePlanCard());
  whenAnnounced(PLANS_CHANGED, () => {
    if (!state.plans.some(({ id }) => id === state.openPlan.id)) closePlanCard();
  });
}
