import { Locator, Page } from '@playwright/test';

interface EditModal {
  /** Points to self (the modal dialog). */
  (): Locator;
  /** High-level interactions. */
  do: {
    /** Clicks the dimmed area beside the dialog. */
    clickBackdrop(): Promise<void>;
    setName(name: string): Promise<void>;
    setDescription(description: string): Promise<void>;
    setDate(date: string): Promise<void>;
    submit(): Promise<void>;
    close(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    name: Locator;
    description: Locator;
    date: Locator;
    error: Locator;
    buttons: {
      submit: Locator;
      close: Locator;
    };
  };
}

export function initEditModal(page: Page): EditModal {
  const root = page.locator('#edit-modal');
  const locators = {
    name: page.locator('#edit-name'),
    description: page.locator('#edit-description'),
    date: page.locator('#edit-date'),
    error: page.locator('#edit-error'),
    buttons: {
      submit: page.locator('#btn-submit-edit'),
      close: page.locator('#btn-close-edit'),
    },
  };
  const interactions = {
    clickBackdrop: async () => root.click({ position: { x: 5, y: 5 } }),
    setName: async (name: string) => locators.name.fill(name),
    setDescription: async (description: string) => locators.description.fill(description),
    setDate: async (date: string) => locators.date.fill(date),
    submit: async () => locators.buttons.submit.click(),
    close: async () => locators.buttons.close.click(),
  };
  return Object.assign(() => root, { locators, do: interactions });
}
