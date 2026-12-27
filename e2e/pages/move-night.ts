import { Locator, Page } from '@playwright/test';
import { cardOf } from './dialog-card';
import { initTripNight } from './trip-day';

interface MoveNight {
  /** Points to self (the dialog for where to sleep). */
  (): Locator;
  /** High-level interactions. */
  do: {
    /** Opens it from the night at this place in the list, counted from 1. */
    open(night: number): Promise<void>;
    /** From the keyboard, as a list may still be moving under the pointer. */
    searchFor(text: string): Promise<void>;
    /** Pushes the night to this kilometre of the two days beside it. */
    pushTo(km: number): Promise<void>;
    close(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    /** The dialog without what is dimmed around it. */
    box: Locator;
    title: Locator;
    /** The day and the hotel it is about. */
    now: Locator;
    field: Locator;
    /** What the search has to say. */
    searchStatus: Locator;
    /** Places that were found, by typing or nearby. */
    places: Locator;
    /** What the hotels nearby and pushing have to say. */
    status: Locator;
    range: Locator;
    pushValue: Locator;
    /** All nights in a row, or only this one. */
    whichNights: Locator;
    buttons: {
      nearby: Locator;
      push: Locator;
      sleepHere: Locator;
      atStart: Locator;
      leaveOpen: Locator;
      close: Locator;
    };
  };
}

export function initMoveNight(page: Page): MoveNight {
  const root = page.locator('#move-night-modal');
  const buttons = {
    nearby: page.locator('#btn-hotels-nearby'),
    push: page.locator('#btn-push-along'),
    sleepHere: page.locator('#btn-push-night'),
    atStart: page.locator('#btn-night-at-start'),
    leaveOpen: page.locator('#btn-night-open'),
    close: page.locator('#btn-close-move-night'),
  };
  const locators = {
    box: cardOf(root),
    title: page.locator('#move-night-title'),
    now: page.locator('#move-night-now'),
    field: root.getByTestId('place-input'),
    searchStatus: root.getByTestId('place-status'),
    places: root.getByTestId('planner-place'),
    status: page.locator('#hotels-status'),
    range: page.locator('#push-night-range'),
    pushValue: page.locator('#push-night-value'),
    whichNights: page.locator('#trip-choice-modal'),
    buttons,
  };
  const interactions = {
    open: async (number: number) => {
      const night = initTripNight(page, number);
      // An open night has its button at once, a hotel once it is selected.
      if (!(await night.locators.move.isVisible())) await night.locators.hotel.click();
      await night.locators.move.click();
    },
    searchFor: async (text: string) => {
      await locators.field.fill(text);
      await locators.field.press('Enter');
    },
    pushTo: (km: number) => locators.range.fill(String(km)),
    close: () => buttons.close.click(),
  };
  return Object.assign(() => root, { do: interactions, locators });
}
