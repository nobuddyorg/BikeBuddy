import { Locator, Page } from '@playwright/test';
import { initCollectionPanel } from './collection-panel';

interface CollectionRule {
  /** Points to self (the dialog that fills a collection by a rule). */
  (): Locator;
  /** One of the twelve, from 1. */
  month(number: number): Locator;
  do: {
    /** By the menu of the open collection. */
    open(): Promise<void>;
    save(): Promise<void>;
    end(): Promise<void>;
    /** Of the first ride that was taken out by hand. */
    putBackIn(): Promise<void>;
  };
  locators: {
    year: Locator;
    region: Locator;
    maxKm: Locator;
    name: Locator;
    /** How many rides fit what is chosen. */
    fitting: Locator;
    /** In the panel of the collection: how many were taken out of it by hand, and which. */
    leftOut: { root: Locator; count: Locator; rides: Locator };
  };
}

export function initCollectionRule(page: Page): CollectionRule {
  const root = page.locator('#rule-modal');
  const locators = {
    year: page.locator('#rule-year'),
    region: page.locator('#rule-region'),
    maxKm: page.locator('#rule-max-km'),
    name: page.locator('#rule-name'),
    fitting: page.locator('#rule-fitting'),
    leftOut: {
      root: page.locator('#collection-rule-left-out'),
      count: page.locator('#collection-rule-left-out-count'),
      rides: page.locator('#collection-rule-left-out-list').getByRole('listitem'),
    },
  };
  const interactions = {
    open: async () => {
      await initCollectionPanel(page).locators.buttons.menu.click();
      await page.locator('#btn-collection-rule').click();
    },
    save: () => page.locator('#btn-save-rule').click(),
    end: () => page.locator('#btn-end-rule').click(),
    putBackIn: async () => {
      await locators.leftOut.count.click();
      await locators.leftOut.rides.first().getByTestId('rule-bring-back').click();
    },
  };
  const month = (number: number) =>
    page
      .locator('#rule-months')
      .getByRole('checkbox')
      .nth(number - 1);
  return Object.assign(() => root, { month, locators, do: interactions });
}
