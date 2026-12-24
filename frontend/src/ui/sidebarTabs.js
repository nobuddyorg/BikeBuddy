import { tabAfterKey } from '../lib/sidebarView.js';
import * as dom from './dom.js';
import { state } from './state.js';
import { exitSelectMode } from './selectMode.js';
import { announce, TOURS_CHANGED } from './events.js';

const TAB_ELEMENTS = {
  planned: { button: dom.plannedTab, panel: dom.plannedPanel },
  done: { button: dom.doneTab, panel: dom.donePanel },
};

export function renderSidebarTabs() {
  const signedIn = Boolean(state.user);
  const tabs = Object.entries(TAB_ELEMENTS);
  const hidesFocus = tabs.some(
    ([tab, { panel }]) => tab !== state.sidebarTab && panel.contains(document.activeElement),
  );
  dom.setVisible(dom.sidebarTabs, signedIn);
  for (const [tab, { button, panel }] of tabs) {
    const selected = tab === state.sidebarTab;
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
    dom.setVisible(panel, signedIn && selected);
  }
  if (hidesFocus) TAB_ELEMENTS[state.sidebarTab].button.focus();
}

/** Shows a tab; the selection belongs to the done tab and ends with it. */
export async function showTab(tab) {
  state.sidebarTab = tab;
  if (tab !== 'done' && state.selectMode) await exitSelectMode();
  else announce(TOURS_CHANGED);
}

function moveByKey(event) {
  const tab = tabAfterKey(state.sidebarTab, event);
  if (!tab) return;
  event.preventDefault();
  TAB_ELEMENTS[tab].button.focus();
  showTab(tab);
}

export function setupSidebarTabs() {
  dom.plannedTab.addEventListener('click', () => showTab('planned'));
  dom.doneTab.addEventListener('click', () => showTab('done'));
  dom.sidebarTabs.addEventListener('keydown', moveByKey);
}
