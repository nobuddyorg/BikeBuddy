import { Locator, Page } from '@playwright/test';

interface ClosedRoad {
  /** Points to self: what the opened day says of its roads. */
  (): Locator;
  /** Raw locators. */
  locators: {
    /** Only where there is a way round. */
    goRound: Locator;
  };
}

export function initClosedRoad(page: Page): ClosedRoad {
  const root = page.locator('#trip-panel').getByTestId('trip-closure');
  return Object.assign(() => root, {
    locators: { goRound: root.getByTestId('trip-go-round') },
  });
}
