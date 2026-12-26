import { Locator, Page } from '@playwright/test';

type Picture = { name: string; mimeType: string; buffer: Buffer };

interface RoadNote {
  /** Points to self (the dialog for a line of the day's note). */
  (): Locator;
  /** The photos that wait for one day; the first row unless told otherwise. */
  waiting(row?: number): Locator;
  /** High-level interactions. */
  do: {
    /** From Today, for its day. */
    openNote(): Promise<void>;
    save(text: string): Promise<void>;
    /** From Today, for its day; answers what the phone asks for. */
    choosePhotos(pictures: Picture[]): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    title: Locator;
    text: Locator;
    saveButton: Locator;
    closeButton: Locator;
    /** All photos of the trip that wait. */
    section: Locator;
    rows: Locator;
    add: Locator;
    discard: Locator;
  };
}

/** The quick note, and the photos that wait on this device for the ride of their day. */
export function initRoadNote(page: Page): RoadNote {
  const root = page.locator('#note-modal');
  const section = page.locator('#waiting-photos');
  const rows = section.getByTestId('waiting-day');
  const locators = {
    title: page.locator('#note-title'),
    text: page.locator('#note-text'),
    saveButton: root.locator('button[type="submit"]'),
    closeButton: page.locator('#btn-close-note'),
    section,
    rows,
    add: section.getByTestId('waiting-add'),
    discard: section.getByTestId('waiting-discard'),
  };
  const interactions = {
    openNote: () => page.locator('#btn-today-note').click(),
    save: async (text: string) => {
      await locators.text.fill(text);
      await locators.saveButton.click();
    },
    choosePhotos: async (pictures: Picture[]) => {
      const asked = page.waitForEvent('filechooser');
      await page.locator('#btn-today-photo').click();
      await (await asked).setFiles(pictures);
    },
  };
  return Object.assign(() => root, {
    waiting: (row = 1) => rows.nth(row - 1),
    locators,
    do: interactions,
  });
}
