import { Locator, Page } from '@playwright/test';

/** One loop that was found. */
interface LoopRow {
  /** Points to self. */
  (): Locator;
  take: Locator;
}

/** The loops for a day of rest, the switch for the roads the rider knows, and holidays. */
interface TripIdeas {
  /** Points to self (the dialog of the loops). */
  (): Locator;
  /** The loop in this place, the best first. */
  loop(number: number): LoopRow;
  /** High-level interactions. */
  do: {
    /** Chooses how long to ride and looks for loops. */
    findLoops(hours: number): Promise<void>;
    /** Shows the roads the rider knows, or no longer. */
    switchRiddenRoads(): Promise<void>;
    close(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    title: Locator;
    close: Locator;
    find: Locator;
    /** What came of the search. */
    status: Locator;
    loops: Locator;
    /** Its `aria-pressed` says whether they are shown. */
    riddenRoads: Locator;
    /** The map, whose `data-ridden-roads` counts their lines. */
    map: Locator;
    /** In the opened day. */
    holidays: Locator;
  };
}

export function initTripIdeas(page: Page): TripIdeas {
  const root = page.locator('#loop-modal');
  const locators = {
    title: page.locator('#loop-title'),
    close: page.locator('#btn-close-loop'),
    find: page.locator('#btn-find-loops'),
    status: page.locator('#loop-status'),
    loops: root.getByTestId('loop'),
    riddenRoads: page.locator('#btn-trip-ridden-roads'),
    map: page.locator('#map'),
    holidays: page.locator('#trip-panel').getByTestId('trip-holiday'),
  };
  const loop = (number: number) => {
    const row = locators.loops.nth(number - 1);
    return Object.assign(() => row, { take: row.getByRole('button') });
  };
  const interactions = {
    findLoops: async (hours: number) => {
      await root.locator(`input[name="loop-hours"][value="${hours}"]`).check();
      await locators.find.click();
    },
    switchRiddenRoads: async () => {
      await page.locator('#btn-trip-menu').click();
      await locators.riddenRoads.click();
    },
    close: () => locators.close.click(),
  };
  return Object.assign(() => root, { loop, do: interactions, locators });
}
