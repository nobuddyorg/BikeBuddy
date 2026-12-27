import { Locator, Page } from '@playwright/test';

/** What every open menu has on a phone, where it is a sheet at the lower edge (ui/menuSheet.js). */
interface MenuSheet {
  /** Points to self (the head of the open one). */
  (): Locator;
  /** Raw locators. */
  locators: { close: Locator };
}

export function initMenuSheet(page: Page): MenuSheet {
  const close = page.getByTestId('menu-sheet-close');
  return Object.assign(() => page.getByTestId('menu-sheet-head'), { locators: { close } });
}
