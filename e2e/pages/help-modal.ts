import { Locator, Page } from '@playwright/test';

interface HelpModal {
  /** Points to self (the modal dialog). */
  (): Locator;
  /** High-level interactions. */
  do: {
    close(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    /** Opens the privacy notice in a new tab. */
    privacyLink: Locator;
    legalLink: Locator;
    /** The question headings, in the order they are laid out. */
    questions: Locator;
    buttons: {
      close: Locator;
    };
  };
}

export function initHelpModal(page: Page): HelpModal {
  const root = page.locator('#help-modal');
  const locators = {
    privacyLink: page.locator('#link-privacy-help'),
    legalLink: page.locator('#link-legal-help'),
    questions: root.locator('.help-content h3').filter({ visible: true }),
    buttons: {
      close: page.locator('#btn-close-help'),
    },
  };
  const interactions = {
    close: async () => locators.buttons.close.click(),
  };
  return Object.assign(() => root, { locators, do: interactions });
}
