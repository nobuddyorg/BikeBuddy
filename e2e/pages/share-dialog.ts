import { Locator, Page } from '@playwright/test';

interface ShareDialog {
  /** Points to self (the modal dialog). */
  (): Locator;
  /** The radio button of a format. */
  format(format: 'story' | 'post' | 'square'): Locator;
  /** Raw locators. */
  locators: {
    /** The canvas the picture is drawn on. */
    preview: Locator;
    /** "No photo" first, then a radio button for each photo. */
    photos: Locator;
    /** A checkbox for each figure. */
    figures: Locator;
    hideHome: Locator;
    homeRadius: Locator;
    status: Locator;
    error: Locator;
    buttons: {
      /** "Share", or "Save" where the browser shares no files. */
      submit: Locator;
      close: Locator;
      /** "Picture to share" in the panel of a tour. */
      openForTour: Locator;
    };
  };
}

export function initShareDialog(page: Page): ShareDialog {
  const root = page.locator('#share-modal');
  const locators = {
    preview: page.locator('#share-preview'),
    photos: page.locator('#share-photos').getByRole('radio'),
    figures: page.locator('#share-figures').getByRole('checkbox'),
    hideHome: page.locator('#share-hide-home'),
    homeRadius: page.locator('#share-home-radius'),
    status: page.locator('#share-status'),
    error: page.locator('#share-error'),
    buttons: {
      submit: page.locator('#btn-share'),
      close: page.locator('#btn-close-share'),
      openForTour: page.locator('#btn-share-tour'),
    },
  };
  const format = (value: string) => page.locator(`input[name="share-format"][value="${value}"]`);
  return Object.assign(() => root, { format, locators });
}
