import { Locator, Page } from '@playwright/test';

interface LineChooser {
  /** Points to self (the list at the finger when several lines are in reach). */
  (): Locator;
  /** The line of the tour with this name. */
  line(name: string): Locator;
  /** Raw locators. */
  locators: {
    title: Locator;
    lines: Locator;
    showAll: Locator;
    /** Opens it for the middle of the map, without a pointer. */
    openAtCentre: Locator;
  };
}

export function initLineChooser(page: Page): LineChooser {
  const root = page.locator('#line-chooser');
  const locators = {
    title: page.locator('#line-chooser-title'),
    lines: root.getByTestId('line-choice'),
    showAll: page.locator('#btn-line-chooser-all'),
    openAtCentre: page.locator('#btn-lines-here'),
  };
  const line = (name: string) => locators.lines.filter({ hasText: name });
  return Object.assign(() => root, { line, locators });
}
