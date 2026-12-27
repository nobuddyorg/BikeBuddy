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
  Object.assign(state, patch);
  renderLists();
  syncUrl();
}

function setupSelection() {
  dom.selectModeButton.addEventListener('click', () => {
    enterSelectMode();
    // The head with this button makes way for the bar.
    dom.cancelSelectButton.focus({ preventScroll: true });
  });
  dom.cancelSelectButton.addEventListener('click', exitSelectMode);
  dom.deleteSelectedButton.addEventListener('click', () =>
    state.sidebarTab === 'planned' ? deleteSelectedPlans() : deleteSelectedTours(),
  );
}

/** Sort and selection: what both lists share. */
export function setupListControls() {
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
