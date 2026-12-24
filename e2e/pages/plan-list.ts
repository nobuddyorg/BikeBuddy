import { expect, Locator, Page } from '@playwright/test';
import { initRoutePlanner } from './route-planner';
import { initSidebarTabs } from './sidebar-tabs';

interface PlanList {
  /** Points to self (the sidebar's planned tab panel). */
  (): Locator;
  /** The row of the plan with this name. */
  row(name: string): Locator;
  /** High-level interactions. */
  do: {
    /** Opens a saved plan from the planned tab; returns once the planner shows it. */
    open(name: string): Promise<void>;
    /** Clicks a plan in the planned tab, whatever comes of it. */
    pick(name: string): Promise<void>;
    retryLoad(): Promise<void>;
    /** Deletes a plan in its row, which only a full list offers. */
    deleteInRow(index: number): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    /** One button per plan shown, newest first. */
    rows: Locator;
    /** One per row while the list is full, else none. */
    deleteButtons: Locator;
    loading: Locator;
    empty: Locator;
    loadError: Locator;
    buttons: {
      retry: Locator;
    };
  };
}

export function initPlanList(page: Page): PlanList {
  const root = page.locator('#planned-panel');
  const locators = {
    rows: page.locator('#plan-list').getByTestId('plan-item'),
    deleteButtons: page.locator('#plan-list').getByTestId('plan-delete'),
    loading: page.locator('#plans-loading'),
    empty: page.locator('#no-plans'),
    loadError: page.locator('#plans-load-error'),
    buttons: {
      retry: page.locator('#btn-retry-plans'),
    },
  };
  // A row carries its full name as its title, beside the figures that are part of its text.
  const row = (name: string) => locators.rows.and(page.getByTitle(name, { exact: true }));
  const pick = async (name: string) => {
    await initSidebarTabs(page).do.showPlanned();
    await row(name).click();
  };
  const interactions = {
    pick,
    open: async (name: string) => {
      await pick(name);
      await expect(initRoutePlanner(page)()).toBeVisible();
    },
    retryLoad: async () => locators.buttons.retry.click(),
    deleteInRow: async (index: number) => locators.deleteButtons.nth(index).click(),
  };
  return Object.assign(() => root, { row, locators, do: interactions });
}
