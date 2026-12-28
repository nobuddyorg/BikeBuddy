import { Locator, Page } from '@playwright/test';
import { initConfirmModal } from './confirm-modal';
import { initTourRow, type TourRow } from './tour-row';

interface TourList {
  /** Points to self (the sidebar holding the list). */
  (): Locator;
  /** The row of the tour with exactly this name. */
  row(name: string): TourRow;
  /** High-level interactions. */
  do: {
    retryLoad(): Promise<void>;
    search(query: string): Promise<void>;
    sortBy(option: string): Promise<void>;
    showOnlyToursInView(): Promise<void>;
    showToursOutOfView(): Promise<void>;
    enterSelectMode(): Promise<void>;
    /** The one that is selected, at once. */
    deleteSelected(): Promise<void>;
    /** Several, which says yes to the question about them. */
    deleteSeveral(): Promise<void>;
    cancelSelect(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    container: Locator;
    rows: Locator;
    names: Locator;
    /** The row content of the tour that is open, if any. */
    current: Locator;
    count: Locator;
    /** The ride of a year ago today, on top of the list on such a day. */
    yearAgo: { root: Locator; open: Locator; hide: Locator };
    /** Below the list, how many rides are in trips and so not in it. */
    ofTrips: Locator;
    empty: Locator;
    loadError: Locator;
    /** Says, without a network, that only the saved trip opens. */
    offline: Locator;
    search: Locator;
    /** Says how many are selected, for a screen reader alone. */
    status: Locator;
    filterInView: {
      toggle: Locator;
      toggleInput: Locator;
    };
    selection: {
      bar: Locator;
      count: Locator;
    };
    buttons: {
      retry: Locator;
      selectMode: Locator;
      deleteSelected: Locator;
      cancelSelect: Locator;
      showAll: Locator;
      sortMenu: Locator;
      sortOptions: Locator;
    };
  };
}

export function initTourList(page: Page): TourList {
  const root = page.locator('#sidebar');
  const container = page.locator('#tour-list');
  const locators = {
    container,
    rows: container.getByTestId('tour-item'),
    names: container.getByTestId('tour-item-name'),
    current: container.getByTestId('tour-item-content').and(page.locator('[aria-current="true"]')),
    count: page.locator('#tour-count'),
    yearAgo: {
      root: page.locator('#year-ago'),
      open: page.locator('#btn-year-ago'),
      hide: page.locator('#btn-hide-year-ago'),
    },
    ofTrips: page.locator('#btn-tours-of-trips'),
    empty: page.locator('#no-tours'),
    loadError: page.locator('#tour-load-error'),
    offline: page.locator('#tours-offline'),
    search: page.locator('#search-input'),
    status: page.locator('#list-status'),
    filterInView: {
      toggle: page.locator('#filter-in-view-toggle'),
      toggleInput: page.locator('#filter-in-view-input'),
    },
    selection: {
      bar: page.locator('#selection-bar'),
      count: page.locator('#selection-count'),
    },
    buttons: {
      retry: page.locator('#btn-retry-tours'),
      selectMode: page.locator('#btn-select-mode'),
      deleteSelected: page.locator('#btn-delete-selected'),
      cancelSelect: page.locator('#btn-cancel-select'),
      showAll: page.locator('#btn-show-all'),
      sortMenu: page.locator('#btn-sort-menu'),
      sortOptions: page.locator('#sort-menu-list [data-value]'),
    },
  };
  const interactions = {
    retryLoad: async () => locators.buttons.retry.click(),
    search: async (query: string) => locators.search.fill(query),
    sortBy: async (option: string) => {
      await locators.buttons.sortMenu.click();
      await page.locator(`#sort-menu-list [data-value="${option}"]`).click();
    },
    showOnlyToursInView: async () => locators.filterInView.toggleInput.check(),
    showToursOutOfView: async () => locators.filterInView.toggleInput.uncheck(),
    enterSelectMode: async () => locators.buttons.selectMode.click(),
    deleteSelected: async () => locators.buttons.deleteSelected.click(),
    deleteSeveral: async () => {
      await locators.buttons.deleteSelected.click();
      await initConfirmModal(page).do.confirm();
    },
    cancelSelect: async () => locators.buttons.cancelSelect.click(),
  };
  const row = (name: string) => initTourRow(page, { list: container, name });
  return Object.assign(() => root, { row, locators, do: interactions });
}
