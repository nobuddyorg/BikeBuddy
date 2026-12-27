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
    /** The distance, the number of rides and the average in one line. */
    figures: Locator;
    /** One row each, which opens the page of that year. */
    years: Locator;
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
    figures: page.locator('#stats-figures'),
    years: root.getByTestId('stats-year'),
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
