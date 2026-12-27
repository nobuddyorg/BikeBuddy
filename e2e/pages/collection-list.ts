import { Locator, Page } from '@playwright/test';
import { initPlaces } from './places';

interface CollectionList {
  /** Points to self (the page of all collections and trips). */
  (): Locator;
  /** The card of the collection with this name, a button that opens it. */
  row(name: string): Locator;
  do: {
    /** Taps the collection's card on the page of collections, whatever comes of it. */
    open(name: string): Promise<void>;
    sortBy(order: 'state' | 'changed' | 'name'): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    rows: Locator;
    /** Every card, of the collections and of the trips. */
    cards: Locator;
    count: Locator;
    empty: Locator;
    offline: Locator;
    loadError: Locator;
    buttons: {
      retry: Locator;
      /** Makes a collection where there is none yet. */
      first: Locator;
      /** "Add to collection" in the bar of select mode. */
      collectSelected: Locator;
      /** "Add to collection" in the panel of a tour. */
      collectTour: Locator;
      /** "Add to collection" below an open plan. */
      collectPlan: Locator;
    };
    /** "Was that a trip?", for rides that may have been one. */
    suggestion: { root: Locator; make: Locator; refuse: Locator };
    /** The cards of the years with rides. */
    years: Locator;
    /** "In: Alps 2026" in the panel of a tour, whose names are buttons. */
    ofTour: Locator;
    linksOfTour: Locator;
  };
}

export function initCollectionList(page: Page): CollectionList {
  const root = page.locator('#collections-page');
  const locators = {
    rows: root.getByTestId('collection-card'),
    cards: root.getByTestId(/^(collection|trip)-card$/),
    count: page.locator('#collections-count'),
    empty: page.locator('#no-collections'),
    offline: page.locator('#collections-offline'),
    loadError: page.locator('#collections-load-error'),
    buttons: {
      retry: page.locator('#btn-retry-collections'),
      first: page.locator('#btn-collection-first'),
      collectSelected: page.locator('#btn-collect-selected'),
      collectTour: page.locator('#btn-collect-tour'),
      collectPlan: page.locator('#btn-collect-plan'),
    },
    suggestion: {
      root: page.locator('#trip-suggestion'),
      make: page.locator('#btn-collect-suggestion'),
      refuse: page.locator('#btn-refuse-suggestion'),
    },
    years: root.getByTestId('year-card'),
    ofTour: page.locator('#detail-collections'),
    linksOfTour: page.locator('#detail-collections').getByTestId('collection-of-tour'),
  };
  const row = (name: string) => locators.rows.filter({ hasText: name });
  const interactions = {
    open: async (name: string) => {
      await initPlaces(page).do.showCollections();
      await row(name).click();
    },
    sortBy: async (order: 'state' | 'changed' | 'name') => {
      await page.locator('#btn-collections-sort').click();
      await page.locator(`#collections-sort-list [data-value="${order}"]`).click();
    },
  };
  return Object.assign(() => root, { row, locators, do: interactions });
}
