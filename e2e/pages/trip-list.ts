import { Locator, Page } from '@playwright/test';

interface TripList {
  /** Points to self (the group of trips on top of the planned tab). */
  (): Locator;
  /** The row of the trip with this name in either tab, a button that opens it. */
  row(name: string): Locator;
  /** Raw locators. */
  locators: {
    rows: Locator;
    /** The group on top of the ridden tab, of trips that are over. */
    past: Locator;
    loadError: Locator;
    buttons: {
      /** "New trip" beside "Plan a route". */
      add: Locator;
      /** Makes a trip of the selected plans. */
      fromSelected: Locator;
      showAll: Locator;
      retry: Locator;
    };
  };
}

export function initTripList(page: Page): TripList {
  const root = page.locator('#trip-group');
  const past = page.locator('#past-trip-group');
  const rows = root.getByTestId('collection-row');
  const locators = {
    rows,
    past,
    loadError: page.locator('#trips-load-error'),
    buttons: {
      add: page.locator('#btn-new-trip'),
      fromSelected: page.locator('#btn-trip-from-selected'),
      showAll: page.locator('#btn-show-all-trips'),
      retry: page.locator('#btn-retry-trips'),
    },
  };
  const row = (name: string) =>
    rows.or(past.getByTestId('collection-row')).filter({ hasText: name });
  return Object.assign(() => root, { row, locators });
}
