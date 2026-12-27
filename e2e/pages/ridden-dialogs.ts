import { Locator, Page } from '@playwright/test';

interface RiddenDialogs {
  /** Asks after an upload whether a ride was a planned route. */
  question: {
    /** Points to self (the modal dialog). */
    (): Locator;
    /** The checkbox of the planned route with this name, where the question is about several. */
    route(name: string): Locator;
    do: { yes(): Promise<void>; no(): Promise<void>; close(): Promise<void> };
    locators: { routes: Locator };
  };
  /** Lists the rides for the one that a planned route was. */
  choice: {
    (): Locator;
    ride(name: string): Locator;
    locators: { search: Locator; fitting: Locator; others: Locator; close: Locator };
  };
}

export function initRiddenDialogs(page: Page): RiddenDialogs {
  const question = page.locator('#ridden-modal');
  const routes = question.getByTestId('ridden-choice');
  const choice = page.locator('#choose-ride-modal');
  return {
    question: Object.assign(() => question, {
      route: (name: string) => routes.filter({ hasText: name }).getByRole('checkbox'),
      do: {
        yes: () => page.locator('#btn-ridden-yes').click(),
        no: () => page.locator('#btn-ridden-no').click(),
        close: () => page.locator('#btn-close-ridden').click(),
      },
      locators: { routes },
    }),
    choice: Object.assign(() => choice, {
      ride: (name: string) => choice.getByTestId('choose-ride-choice').filter({ hasText: name }),
      locators: {
        search: page.locator('#choose-ride-search'),
        fitting: page.locator('#choose-ride-fitting').getByTestId('choose-ride-choice'),
        others: page.locator('#choose-ride-others').getByTestId('choose-ride-choice'),
        close: page.locator('#btn-close-choose-ride'),
      },
    }),
  };
}
