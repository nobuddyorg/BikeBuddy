import { Locator, Page } from '@playwright/test';

interface Lightbox {
  /** Points to self (the full-screen photo viewer). */
  (): Locator;
  /** High-level interactions. */
  do: {
    /** Asks to delete the photo shown, which opens the question about it. */
    askToDelete(): Promise<void>;
    close(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    image: Locator;
    counter: Locator;
    buttons: {
      delete: Locator;
      /** Instead of Delete, for a photo that was opened from a collection. */
      star: Locator;
      useAsCover: Locator;
      dismiss: Locator;
      next: Locator;
      close: Locator;
    };
  };
}

export function initLightbox(page: Page): Lightbox {
  const root = page.locator('#lightbox');
  const locators = {
    image: page.locator('#lightbox-img'),
    counter: page.locator('#lightbox-counter'),
    buttons: {
      delete: page.locator('#btn-lightbox-delete'),
      star: page.locator('#btn-lightbox-star'),
      useAsCover: page.locator('#btn-lightbox-cover'),
      dismiss: page.locator('#btn-lightbox-dismiss'),
      next: page.locator('#btn-lightbox-next'),
      close: page.locator('#btn-close-lightbox'),
    },
  };
  const interactions = {
    askToDelete: async () => locators.buttons.delete.click(),
    close: async () => locators.buttons.close.click(),
  };
  return Object.assign(() => root, { locators, do: interactions });
}
