import { Locator, Page } from '@playwright/test';

interface StatsModal {
  /** Points to self (the modal dialog). */
  (): Locator;
  /** High-level interactions. */
  do: {
    close(): Promise<void>;
    openLongestTour(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    totalDistance: Locator;
    totalCount: Locator;
    tiles: Locator;
    longest: {
      /** The row that opens the longest tour. */
      button: Locator;
      label: Locator;
      detail: Locator;
    };
    buttons: {
      close: Locator;
    };
  };
}

export function initStatsModal(page: Page): StatsModal {
  const root = page.locator('#stats-modal');
  const locators = {
    totalDistance: page.locator('#stats-total-distance'),
    totalCount: page.locator('#stats-total-count'),
    tiles: root.getByTestId('stat-tile'),
    longest: {
      button: page.locator('#btn-stats-longest'),
      label: page.locator('#btn-stats-longest .stats-longest-label'),
      detail: page.locator('#stats-longest-detail'),
    },
    buttons: {
      close: page.locator('#btn-close-stats'),
    },
  };
  const interactions = {
    close: async () => locators.buttons.close.click(),
    openLongestTour: async () => locators.longest.button.click(),
  };
  return Object.assign(() => root, { locators, do: interactions });
}
