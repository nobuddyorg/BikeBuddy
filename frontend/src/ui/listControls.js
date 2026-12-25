import * as i18n from './i18n.js';
import { state } from './state.js';
import * as dom from './dom.js';
import { debounce } from '../lib/debounce.js';
import { NEW_PLAN_SAVING, whenAnnounced } from './events.js';
import { deleteSelectedPlans, renderPlans } from './planList.js';
import { syncUrl } from './router.js';
import { enterSelectMode, exitSelectMode } from './selectMode.js';
import { renderSidebar } from './sidebar.js';
import { deleteSelectedTours } from './tourRemoval.js';

const t = i18n.t;

const DEBOUNCE_MS = 200;

function renderLists() {
  renderSidebar();
  renderPlans();
}

function applyListFilter(patch) {
  Object.assign(state, patch, { page: 1 });
  renderLists();
  syncUrl();
}

// A hidden badge has no known count.
function announceCounts() {
  dom.listStatus.textContent = [
    { label: t('sidebar.tabPlanned'), badge: dom.planCountBadge },
    { label: t('sidebar.tabDone'), badge: dom.tourCountBadge },
  ]
    .filter(({ badge }) => !dom.isHidden(badge))
    .map(({ label, badge }) => `${label} ${badge.textContent}`)
    .join(', ');
}

function clearSearch() {
  dom.tourSearchInput.value = '';
  dom.hideElement(dom.tourSearchClearButton);
  applyListFilter({ search: '' });
}

function setupSearch() {
  // Only the list re-render waits for typing to pause; the input and clear button follow at once.
  const renderSearchResults = debounce(() => {
    renderLists();
    announceCounts();
    syncUrl();
  }, DEBOUNCE_MS);
  dom.tourSearchInput.addEventListener('input', () => {
    Object.assign(state, { search: dom.tourSearchInput.value, page: 1 });
    dom.setVisible(dom.tourSearchClearButton, state.search.length > 0);
    renderSearchResults();
  });
  dom.tourSearchClearButton.addEventListener('click', () => {
    clearSearch();
    announceCounts();
    dom.tourSearchInput.focus();
  });
  whenAnnounced(NEW_PLAN_SAVING, () => {
    if (state.search) clearSearch();
  });
}

function turnPage(step) {
  state.page += step;
  renderSidebar();
  dom.listStatus.textContent = dom.tourPagerLabel.textContent;
  dom.tourList.firstElementChild.scrollIntoView({ block: 'nearest' });
}

function setupPager() {
  dom.tourPagerPreviousButton.addEventListener('click', () => {
    turnPage(-1);
    if (dom.tourPagerPreviousButton.disabled)
      dom.tourPagerNextButton.focus({ preventScroll: true });
  });
  dom.tourPagerNextButton.addEventListener('click', () => {
    turnPage(1);
    if (dom.tourPagerNextButton.disabled)
      dom.tourPagerPreviousButton.focus({ preventScroll: true });
  });
}

function setupSelection() {
  dom.selectModeButton.addEventListener('click', () =>
    state.selectMode ? exitSelectMode() : enterSelectMode(),
  );
  dom.cancelSelectButton.addEventListener('click', () => {
    exitSelectMode();
    // The bar with this button is gone; the page stays where the rider scrolled it.
    dom.selectModeButton.focus({ preventScroll: true });
  });
  dom.deleteSelectedButton.addEventListener('click', () =>
    state.sidebarTab === 'planned' ? deleteSelectedPlans() : deleteSelectedTours(),
  );
}

/** Search, sort, selection and pages: what both lists share. */
export function setupListControls() {
  setupSearch();
  setupPager();
  setupSelection();
  dom.tourSortSelect.addEventListener('change', () =>
    applyListFilter({ sort: dom.tourSortSelect.value }),
  );
  dom.inViewCheckbox.addEventListener('change', () =>
    applyListFilter({ filterInView: dom.inViewCheckbox.checked }),
  );
}
