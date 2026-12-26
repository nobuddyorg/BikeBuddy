import { state } from './state.js';
import * as dom from './dom.js';
import { SORT_OPTIONS } from '../lib/tours.js';
import { wireSortMenu } from './sortMenu.js';
import { deleteSelectedPlans, renderPlans } from './planList.js';
import { syncUrl } from './router.js';
import { enterSelectMode, exitSelectMode } from './selectMode.js';
import { renderSidebar } from './sidebar.js';
import { deleteSelectedTours } from './tourRemoval.js';

function renderLists() {
  renderSidebar();
  renderPlans();
}

function applyListFilter(patch) {
  Object.assign(state, patch, { page: 1 });
  renderLists();
  syncUrl();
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

/** Sort, selection and pages: what both lists share. */
export function setupListControls() {
  setupPager();
  setupSelection();
  wireSortMenu({
    container: dom.sortMenu,
    trigger: dom.sortMenuButton,
    menu: dom.sortMenuList,
    options: SORT_OPTIONS,
    chosen: () => state.sort,
    onChoose: (sort) => applyListFilter({ sort }),
  });
  dom.inViewCheckbox.addEventListener('change', () =>
    applyListFilter({ filterInView: dom.inViewCheckbox.checked }),
  );
}
