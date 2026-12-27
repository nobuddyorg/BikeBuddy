import { Locator, Page } from '@playwright/test';
import { cardOf } from './dialog-card';

/** What somebody sees who signed in while there is no place for them. */
interface RefusalModal {
  /** Points to self (the modal dialog). */
  (): Locator;
  /** High-level interactions. */
  do: {
    deleteSignInAccount(): Promise<void>;
    close(): Promise<void>;
    /** Clicks the dimmed area beside the dialog. */
    clickBackdrop(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    /** The dialog's visible card inside the dimmed overlay. */
    card: Locator;
    reason: Locator;
    /** Leads to the instructions for a copy of one's own. */
    hostingLink: Locator;
    /** Says that the sign-in account is going to be deleted. */
    status: Locator;
    error: Locator;
    buttons: {
      deleteSignInAccount: Locator;
      close: Locator;
    };
  };
}

export function initRefusalModal(page: Page): RefusalModal {
  const root = page.locator('#refusal-modal');
  const locators = {
    card: cardOf(root),
    reason: page.locator('#refusal-reason'),
    hostingLink: page.locator('#link-hosting-refusal'),
    status: page.locator('#refusal-status'),
    error: page.locator('#refusal-error'),
    buttons: {
      deleteSignInAccount: page.locator('#btn-refusal-delete'),
      close: page.locator('#btn-close-refusal'),
    },
  };
  const interactions = {
    deleteSignInAccount: async () => locators.buttons.deleteSignInAccount.click(),
    close: async () => locators.buttons.close.click(),
    clickBackdrop: async () => root.click({ position: { x: 5, y: 5 } }),
  };
  return Object.assign(() => root, { locators, do: interactions });
}
