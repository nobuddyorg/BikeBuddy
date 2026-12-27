import { Locator, Page } from '@playwright/test';

interface PlanCard {
  /** Points to self (a saved plan beside its list, on a desktop only). */
  (): Locator;
  /** High-level interactions. */
  do: {
    /** Opens the plan in the planner. */
    edit(): Promise<void>;
    close(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    name: Locator;
    distance: Locator;
    /** The places the plan leads through. */
    places: Locator;
    buttons: {
      close: Locator;
      edit: Locator;
      downloadGpx: Locator;
      /** Puts the plan into a collection. */
      collect: Locator;
      menu: Locator;
      uploadRide: Locator;
      markDone: Locator;
      useAsDay: Locator;
    };
  };
}

export function initPlanCard(page: Page): PlanCard {
  const root = page.locator('#plan-card');
  const locators = {
    name: page.locator('#plan-card-name'),
    distance: page.locator('#plan-card-distance'),
    places: page.locator('#plan-card-places'),
    buttons: {
      close: page.locator('#btn-close-plan-card'),
      edit: page.locator('#btn-edit-plan'),
      downloadGpx: page.locator('#btn-download-plan'),
      collect: page.locator('#btn-collect-shown-plan'),
      menu: page.locator('#btn-plan-card-menu'),
      uploadRide: page.locator('#btn-plan-card-upload-ride'),
      markDone: page.locator('#btn-plan-card-mark-done'),
      useAsDay: page.locator('#btn-plan-card-as-day'),
    },
  };
  const interactions = {
    edit: async () => locators.buttons.edit.click(),
    close: async () => locators.buttons.close.click(),
  };
  return Object.assign(() => root, { locators, do: interactions });
}
