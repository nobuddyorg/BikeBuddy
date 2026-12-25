import { Locator, Page } from '@playwright/test';

interface CollectionList {
  /** Points to self (the group on top of the ridden tab). */
  (): Locator;
  /** The row of the collection with this name, a button that opens it. */
  row(name: string): Locator;
  /** Raw locators. */
  locators: {
    rows: Locator;
    loadError: Locator;
    buttons: {
      add: Locator;
      showAll: Locator;
      retry: Locator;
      /** "Add to collection" in the bar of select mode. */
      collectSelected: Locator;
      /** "Add to collection" in the panel of a tour. */
      collectTour: Locator;
    };
    /** "In: Alps 2026" in the panel of a tour, whose names are buttons. */
    ofTour: Locator;
    linksOfTour: Locator;
  };
}

export function initCollectionList(page: Page): CollectionList {
  const root = page.locator('#collection-group');
  const locators = {
    rows: root.getByTestId('collection-row'),
    loadError: page.locator('#collections-load-error'),
    buttons: {
      add: page.locator('#btn-new-collection'),
      showAll: page.locator('#btn-show-all-collections'),
      retry: page.locator('#btn-retry-collections'),
      collectSelected: page.locator('#btn-collect-selected'),
      collectTour: page.locator('#btn-collect-tour'),
    },
    ofTour: page.locator('#detail-collections'),
    linksOfTour: page.locator('#detail-collections').getByTestId('collection-of-tour'),
  };
  const row = (name: string) => locators.rows.filter({ hasText: name });
  return Object.assign(() => root, { row, locators });
}
