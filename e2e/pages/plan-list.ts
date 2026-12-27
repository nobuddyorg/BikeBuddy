import { expect, Locator, Page } from '@playwright/test';
import { initPlanCard } from './plan-card';
import { initRoutePlanner } from './route-planner';
import { initSidebarTabs } from './sidebar-tabs';
import { initTourRow, type TourRow } from './tour-row';

interface PlanList {
  /** Points to self (the sidebar's planned tab panel). */
  (): Locator;
  /** The row of the plan with this name. */
  row(name: string): Locator;
  /** What a finger does on the row of the plan with this name. */
  gestures(name: string): TourRow;
  /** High-level interactions. */
  do: {
    /** Opens a saved plan in the planner, on a desktop from its card; returns once it shows there. */
    open(name: string): Promise<void>;
    /** Clicks a plan in the planned tab, whatever comes of it. */
    pick(name: string): Promise<void>;
    retryLoad(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    /** One button per plan shown, or one checkbox in select mode. */
    rows: Locator;
    names: Locator;
    loading: Locator;
    empty: Locator;
    loadError: Locator;
    buttons: {
      retry: Locator;
      /** Plans a route where there is none yet. */
      first: Locator;
    };
  };
}

export function initPlanList(page: Page): PlanList {
  const root = page.locator('#planned-panel');
  const list = page.locator('#plan-list');
  const locators = {
    rows: list.getByTestId('tour-item-content'),
    names: list.getByTestId('tour-item-name'),
    loading: page.locator('#plans-loading'),
    empty: page.locator('#no-plans'),
    loadError: page.locator('#plans-load-error'),
    buttons: {
      retry: page.locator('#btn-retry-plans'),
      first: page.locator('#btn-plan-first'),
    },
  };
  const gestures = (name: string) => initTourRow(page, { list, name });
  const row = (name: string) => gestures(name).locators.content;
  const pick = async (name: string) => {
    await initSidebarTabs(page).do.showPlanned();
    await row(name).click();
  };
  const interactions = {
    pick,
    open: async (name: string) => {
      const planner = initRoutePlanner(page)();
      const card = initPlanCard(page);
      // Pressed again, its row would close it.
      const isOnCard = await card.locators.name.filter({ visible: true, hasText: name }).count();
      if (!isOnCard) await pick(name);
      await expect(planner.or(card()).filter({ visible: true })).toBeVisible();
      if (await card().isVisible()) await card.do.edit();
      await expect(planner).toBeVisible();
    },
    retryLoad: async () => locators.buttons.retry.click(),
  };
  return Object.assign(() => root, { row, gestures, locators, do: interactions });
}
