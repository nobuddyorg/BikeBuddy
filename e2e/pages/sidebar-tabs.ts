import { expect, Locator, Page } from '@playwright/test';

interface SidebarTabs {
  /** Points to self (the tablist above the sidebar's two lists). */
  (): Locator;
  /** High-level interactions; each returns once its list is shown. */
  do: {
    showPlanned(): Promise<void>;
    showDone(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    planned: Locator;
    done: Locator;
    /** Hidden until the plans have loaded once. */
    planCount: Locator;
    /** Says on the planned tab that the plans did not load. */
    failedMark: Locator;
    /** The same for the tours on the done tab. */
    toursFailedMark: Locator;
    panels: {
      planned: Locator;
      done: Locator;
    };
  };
}

export function initSidebarTabs(page: Page): SidebarTabs {
  const root = page.locator('#sidebar-tabs');
  const locators = {
    planned: page.locator('#tab-planned'),
    done: page.locator('#tab-done'),
    planCount: page.locator('#plan-count'),
    failedMark: page.locator('#plans-failed'),
    toursFailedMark: page.locator('#tours-failed'),
    panels: {
      planned: page.locator('#planned-panel'),
      done: page.locator('#done-panel'),
    },
  };
  const interactions = {
    showPlanned: async () => {
      await locators.planned.click();
      await expect(locators.panels.planned).toBeVisible();
    },
    showDone: async () => {
      await locators.done.click();
      await expect(locators.panels.done).toBeVisible();
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}
