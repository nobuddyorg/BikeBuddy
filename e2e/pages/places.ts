import { expect, Locator, Page } from '@playwright/test';

type NewThing = 'upload' | 'planRoute' | 'trip' | 'collection';

interface Places {
  /** Points to self (the rail, on a phone the bar), hidden from the riders who are not signed in. */
  (): Locator;
  /** High-level interactions; each returns once its place is shown. */
  do: {
    showTours(): Promise<void>;
    showCollections(): Promise<void>;
    /** On a phone alone: beside the rail the map is always there. */
    showMap(): Promise<void>;
    openNewMenu(): Promise<void>;
    /** Chooses from the menu of the +. */
    start(thing: NewThing): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    /** The place that is open. */
    current: Locator;
    buttons: {
      tours: Locator;
      collections: Locator;
      map: Locator;
      /** The +. */
      add: Locator;
    };
    newMenu: Locator;
    /** What the + offers. */
    newItems: Record<NewThing, Locator>;
  };
}

export function initPlaces(page: Page): Places {
  const root = page.locator('#main-nav');
  const locators = {
    current: root.locator('[aria-current="page"]'),
    buttons: {
      tours: page.locator('#btn-place-tours'),
      collections: page.locator('#btn-place-collections'),
      map: page.locator('#btn-place-map'),
      add: page.locator('#btn-new'),
    },
    newMenu: page.locator('#new-menu'),
    newItems: {
      upload: page.locator('#btn-upload'),
      planRoute: page.locator('#btn-plan-route'),
      trip: page.locator('#btn-new-trip'),
      collection: page.locator('#btn-new-collection'),
    },
  };
  const openNewMenu = async () => {
    await locators.buttons.add.click();
    await expect(locators.newMenu).toBeVisible();
  };
  const interactions = {
    showTours: async () => {
      await locators.buttons.tours.click();
      await expect(page.locator('#tours-page')).toBeVisible();
    },
    showCollections: async () => {
      await locators.buttons.collections.click();
      await expect(page.locator('#collections-page')).toBeVisible();
    },
    showMap: async () => locators.buttons.map.click(),
    openNewMenu,
    start: async (thing: NewThing) => {
      await openNewMenu();
      await locators.newItems[thing].click();
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}
