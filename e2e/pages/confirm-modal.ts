import { Locator, Page } from '@playwright/test';

interface ConfirmModal {
  /** Points to self (the modal dialog). */
  (): Locator;
  /** High-level interactions. */
  do: {
    confirm(): Promise<void>;
    dismiss(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    /** The dialog's visible card inside the dimmed overlay. */
    card: Locator;
    message: Locator;
    buttons: {
      ok: Locator;
      cancel: Locator;
      close: Locator;
    };
  };
}

export function initConfirmModal(page: Page): ConfirmModal {
  const root = page.locator('#confirm-modal');
  const locators = {
    card: root.locator('.modal'),
    message: page.locator('#confirm-modal-message'),
    buttons: {
      ok: page.locator('#btn-confirm-ok'),
      cancel: page.locator('#btn-confirm-cancel'),
      close: page.locator('#btn-close-confirm'),
    },
  };
  const interactions = {
    confirm: async () => locators.buttons.ok.click(),
    dismiss: async () => locators.buttons.cancel.click(),
  };
  return Object.assign(() => root, { locators, do: interactions });
}
