import { Locator, Page } from '@playwright/test';

interface TripRides {
  /** Points to self (the rides on offer in an open trip). */
  (): Locator;
  /** The offer of the ride with this name. */
  offer(name: string): Locator;
  /** The ride with this name in the opened card of its day. */
  ridden(name: string): Locator;
  /** High-level interactions. */
  do: {
    add(name: string): Promise<void>;
    dismiss(name: string): Promise<void>;
    /** Opens the ride over the trip. */
    open(name: string): Promise<void>;
    takeOff(name: string): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    offers: Locator;
    addAll: Locator;
    /** Of the opened days, in their order. */
    ridden: Locator;
    /** All rides in no trip, to choose one for a day. */
    choice: Record<'root' | 'search' | 'rides' | 'none' | 'close', Locator>;
  };
}

export function initTripRides(page: Page): TripRides {
  const root = page.locator('#ride-offers');
  const locators = {
    offers: root.getByTestId('ride-offer'),
    addAll: page.locator('#btn-add-all-rides'),
    ridden: page.locator('#trip-days').getByTestId('day-ride'),
    choice: {
      root: page.locator('#day-rides-modal'),
      search: page.locator('#day-ride-search'),
      rides: page.locator('#day-ride-list').getByTestId('day-ride-choice'),
      none: page.locator('#day-rides-none'),
      close: page.locator('#btn-close-day-rides'),
    },
  };
  const offer = (name: string) => locators.offers.filter({ hasText: name });
  const ridden = (name: string) => locators.ridden.filter({ hasText: name });
  const interactions = {
    add: (name: string) => offer(name).getByTestId('trip-add-ride').click(),
    dismiss: (name: string) => offer(name).getByTestId('trip-dismiss-ride').click(),
    open: (name: string) => ridden(name).getByTestId('trip-open-ride').click(),
    takeOff: (name: string) => ridden(name).getByTestId('trip-remove-ride').click(),
  };
  return Object.assign(() => root, { offer, ridden, locators, do: interactions });
}
