import { Locator, Page } from '@playwright/test';
import { initConfirmModal } from './confirm-modal';

interface TripPanel {
  /** Points to self (the open trip). */
  (): Locator;
  /** The card of the day with this number. */
  day(number: number): Locator;
  /** Its head, a button that selects the day and opens it. */
  dayHead(number: number): Locator;
  /** High-level interactions. */
  do: {
    close(): Promise<void>;
    /** Opens the dialog for the first day, sets it and saves. */
    setDate(date: string): Promise<void>;
    /** Opens the dialog and takes the date away. */
    clearDate(): Promise<void>;
    rename(name: string): Promise<void>;
    /** Answers the question as well. */
    delete(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    title: Locator;
    figures: Locator;
    description: Locator;
    /** What saving has to say. */
    saveStatus: Locator;
    /** What a screen reader hears of a selection or a change. */
    status: Locator;
    loadError: Locator;
    days: Locator;
    nights: Locator;
    buttons: {
      undo: Locator;
      menu: Locator;
      /** The dates, or "Set a date". */
      date: Locator;
      earlier: Locator;
      later: Locator;
      retry: Locator;
      close: Locator;
    };
  };
}

export function initTripPanel(page: Page): TripPanel {
  const root = page.locator('#trip-panel');
  const buttons = {
    undo: page.locator('#btn-undo-trip'),
    menu: page.locator('#btn-trip-menu'),
    date: page.locator('#btn-trip-date'),
    earlier: page.locator('#btn-trip-earlier'),
    later: page.locator('#btn-trip-later'),
    retry: page.locator('#btn-retry-trip'),
    close: page.locator('#btn-close-trip'),
  };
  const locators = {
    title: page.locator('#trip-title'),
    figures: page.locator('#trip-figures'),
    description: page.locator('#trip-description'),
    saveStatus: page.locator('#trip-save-status'),
    status: page.locator('#trip-status'),
    loadError: page.locator('#trip-load-error'),
    days: root.getByTestId('trip-day'),
    nights: root.getByTestId('trip-night'),
    buttons,
  };
  const day = (number: number) => locators.days.nth(number - 1);
  const interactions = {
    close: () => buttons.close.click(),
    setDate: async (date: string) => {
      await buttons.date.click();
      await page.locator('#trip-date-input').fill(date);
      await page.locator('#btn-save-trip-date').click();
    },
    clearDate: async () => {
      await buttons.date.click();
      await page.locator('#btn-trip-no-date').click();
    },
    rename: async (name: string) => {
      await buttons.menu.click();
      await page.locator('#btn-edit-trip').click();
      await page.locator('#collection-edit-name').fill(name);
      await page.locator('#btn-save-collection-edit').click();
    },
    delete: async () => {
      await buttons.menu.click();
      await page.locator('#btn-delete-trip').click();
      await initConfirmModal(page).do.confirm();
    },
  };
  const dayHead = (number: number) => day(number).getByTestId('trip-day-head');
  return Object.assign(() => root, { day, dayHead, locators, do: interactions });
}
