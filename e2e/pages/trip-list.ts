import { Locator, Page } from '@playwright/test';
import { initPlaces } from './places';

interface TripList {
  /** Points to self (the cards of the page of collections, which has the trips too). */
  (): Locator;
  /** The card of the trip with this name, a button that opens it. */
  row(name: string): Locator;
  do: {
    /** Taps the trip's card on the page of collections, whatever comes of it. */
    open(name: string): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    rows: Locator;
    /** Makes a trip of the selected plans. */
    fromSelected: Locator;
  };
}

export function initTripList(page: Page): TripList {
  const root = page.locator('#collection-cards');
  const locators = {
    rows: root.getByTestId('trip-card'),
    fromSelected: page.locator('#btn-trip-from-selected'),
  };
  const row = (name: string) => locators.rows.filter({ hasText: name });
  const interactions = {
    open: async (name: string) => {
      await initPlaces(page).do.showCollections();
      await row(name).click();
    },
  };
  return Object.assign(() => root, { row, locators, do: interactions });
}
