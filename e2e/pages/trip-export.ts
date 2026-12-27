import { readFile } from 'node:fs/promises';
import { Download, Locator, Page } from '@playwright/test';
import { cardOf } from './dialog-card';

interface SavedFile {
  name: string;
  text: string;
}

interface TripExport {
  /** Points to self (the modal dialog). */
  (): Locator;
  /** High-level interactions. */
  do: {
    /** From the menu of the open trip. */
    open(): Promise<void>;
    /** What the button saves on the device, `count` files. */
    save(button: Locator, count?: number): Promise<SavedFile[]>;
    copyTrip(): Promise<void>;
    /** The dialog itself is `modal.share`. */
    openPicture(): Promise<void>;
    /** Opens the menu of the day with this number. */
    openDayMenu(number: number): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    card: Locator;
    calendar: Locator;
    gpx: Locator;
    gpxPerDay: Locator;
    file: Locator;
    print: Locator;
    hideHome: Locator;
    notes: Locator;
    contacts: Locator;
    prices: Locator;
    /** What the trip file may have, each with its words. */
    choiceLines: Locator;
    status: Locator;
    error: Locator;
    close: Locator;
    /** What goes on paper, never on screen. */
    roadBook: Locator;
    roadBookPages: Locator;
    /** In the menu of a day. */
    dayGpx: Locator;
    dayToPlans: Locator;
    /** In the planner, for a saved plan. */
    planAsDay: Locator;
    /** The trips it offers then, and a new one. */
    choices: Locator;
  };
}

async function readBack(download: Download): Promise<SavedFile> {
  return {
    name: download.suggestedFilename(),
    text: await readFile(await download.path(), 'utf8'),
  };
}

export function initTripExport(page: Page): TripExport {
  const root = page.locator('#trip-export-modal');
  const locators = {
    card: cardOf(root),
    calendar: page.locator('#btn-export-calendar'),
    gpx: page.locator('#btn-export-gpx'),
    gpxPerDay: page.locator('#btn-export-gpx-days'),
    file: page.locator('#btn-export-file'),
    print: page.locator('#btn-print-trip'),
    hideHome: page.locator('#trip-file-hide-home'),
    notes: page.locator('#trip-file-notes'),
    contacts: page.locator('#trip-file-contacts'),
    prices: page.locator('#trip-file-prices'),
    choiceLines: root.locator('label').filter({ has: page.getByRole('checkbox') }),
    status: page.locator('#trip-export-status'),
    error: page.locator('#trip-export-error'),
    close: page.locator('#btn-close-trip-export'),
    roadBook: page.locator('#trip-road-book'),
    roadBookPages: page.getByTestId('road-book-page'),
    dayGpx: page.locator('#btn-day-gpx'),
    dayToPlans: page.locator('#btn-day-to-plans'),
    planAsDay: page.locator('#btn-plan-as-day'),
    choices: page.getByTestId('trip-choice'),
  };
  const openTripMenu = () => page.locator('#btn-trip-menu').click();
  const interactions = {
    open: async () => {
      await openTripMenu();
      await page.locator('#btn-export-trip').click();
    },
    save: async (button: Locator, count = 1) => {
      const downloads: Download[] = [];
      const areAllThere = new Promise<void>((resolve) => {
        const collect = (download: Download) => {
          downloads.push(download);
          if (downloads.length < count) return;
          page.off('download', collect);
          resolve();
        };
        page.on('download', collect);
      });
      await button.click();
      await areAllThere;
      return Promise.all(downloads.map(readBack));
    },
    copyTrip: async () => {
      await openTripMenu();
      await page.locator('#btn-copy-trip').click();
    },
    openPicture: async () => {
      await openTripMenu();
      await page.locator('#btn-share-trip').click();
    },
    openDayMenu: (number: number) =>
      page
        .locator('#trip-panel')
        .getByTestId('trip-day')
        .nth(number - 1)
        .locator('[data-action="day-menu"]')
        .click(),
  };
  return Object.assign(() => root, { locators, do: interactions });
}
