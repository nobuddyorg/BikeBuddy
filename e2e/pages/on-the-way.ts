import { Locator, Page } from '@playwright/test';

/** Places on the way, and how far the tank lasts. */
interface OnTheWay {
  /** Points to self (the dialog of the places). */
  (): Locator;
  /** The row of the place with this text. */
  place(text: string): Locator;
  /** High-level interactions. */
  do: {
    /** Says for the whole open trip how far a full tank lasts. */
    setRange(km: number): Promise<void>;
    /** Asks for places of a kind, as it is called there. */
    search(kind: string): Promise<void>;
    /** Puts the place with this text into the day. */
    add(text: string): Promise<void>;
    close(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    title: Locator;
    close: Locator;
    range: Locator;
    kind: Locator;
    /** How far into the day, with its slider. */
    where: Locator;
    km: Locator;
    kmValue: Locator;
    search: Locator;
    status: Locator;
    places: Locator;
    /** In the opened day: where the range ends, its heights and the button for a station. */
    fuelEnd: Locator;
    hills: Locator;
    findFuel: Locator;
    /** The same place on the map. */
    fuelPin: Locator;
  };
}

export function initOnTheWay(page: Page): OnTheWay {
  const places = page.getByTestId('nearby-place');
  const locators = {
    title: page.locator('#nearby-title'),
    close: page.locator('#btn-close-nearby'),
    range: page.locator('#trip-default-range'),
    kind: page.locator('#nearby-kind'),
    where: page.locator('#nearby-where'),
    km: page.locator('#nearby-km'),
    kmValue: page.locator('#nearby-km-value'),
    search: page.locator('#btn-search-nearby'),
    status: page.locator('#nearby-status'),
    places,
    fuelEnd: page.getByTestId('trip-fuel-ends'),
    hills: page.getByTestId('trip-fuel-hills'),
    findFuel: page.getByTestId('trip-find-fuel'),
    fuelPin: page.getByTestId('trip-pin-fuel'),
  };
  const place = (text: string) => places.filter({ hasText: text });
  const interactions = {
    setRange: async (km: number) => {
      await page.locator('#btn-trip-menu').click();
      await page.locator('#btn-trip-defaults').click();
      await locators.range.fill(String(km));
      await page.locator('#btn-save-trip-defaults').click();
    },
    search: async (kind: string) => {
      await locators.kind.selectOption({ label: kind });
      await locators.search.click();
    },
    add: (text: string) => place(text).getByRole('button').click(),
    close: () => locators.close.click(),
  };
  return Object.assign(() => page.locator('#nearby-modal'), {
    ...{ place, locators },
    do: interactions,
  });
}
