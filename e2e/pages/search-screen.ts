import { expect, Locator, Page } from '@playwright/test';

interface SearchScreen {
  /** Points to self (above the lists of tours, and a screen of its own on a phone). */
  (): Locator;
  /** A result with exactly this name, a button that opens it. */
  hit(name: string): Locator;
  /** The letters of a result's name, or of the words from its description, that are marked. */
  marksIn(hit: Locator): { name: Locator; excerpt: Locator };
  /** High-level interactions. */
  do: {
    open(): Promise<void>;
    /** From the list of tours: opens the search and looks for this. */
    find(word: string): Promise<void>;
    close(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    field: Locator;
    hits: Locator;
    /** The names of the results. */
    names: Locator;
    /** The words from a description that make a tour a result. */
    excerpts: Locator;
    /** Shows the rest of a long group. */
    more: Locator;
    /** The results by where they are: ridden, planned, collections. */
    groups: Locator;
    /** One checkbox each. */
    filters: Locator;
    withoutFilters: Locator;
    lastSearches: Locator;
    /** The names of the newest rides, on a phone until there is a last search. */
    newest: Locator;
    nothing: Locator;
    /** Says how many were found, for a screen reader alone. */
    status: Locator;
    buttons: { open: Locator; close: Locator; clear: Locator; startAnew: Locator };
  };
}

export function initSearchScreen(page: Page): SearchScreen {
  const root = page.locator('#search-screen');
  const locators = {
    field: page.locator('#search-input'),
    hits: root.getByTestId('search-hit'),
    names: root.getByTestId('search-hit-name'),
    excerpts: root.getByTestId('search-hit-excerpt'),
    more: root.getByTestId('search-more'),
    groups: root.getByTestId('search-group'),
    filters: root.getByTestId('search-filter').getByRole('checkbox'),
    withoutFilters: page.locator('#btn-search-all'),
    lastSearches: root.getByTestId('last-search'),
    newest: page.locator('#last-search-list').getByTestId('search-hit-name'),
    nothing: page.locator('#search-nothing'),
    status: page.locator('#search-status'),
    buttons: {
      open: page.locator('#btn-search'),
      close: page.locator('#btn-close-search'),
      clear: page.locator('#btn-search-clear'),
      startAnew: page.locator('#btn-search-empty'),
    },
  };
  const open = async () => {
    await locators.buttons.open.click();
    await expect(locators.field).toBeVisible();
  };
  const interactions = {
    open,
    find: async (word: string) => {
      await open();
      await locators.field.fill(word);
    },
    close: async () => locators.buttons.close.click(),
  };
  const hit = (name: string) =>
    locators.hits.filter({
      has: page.getByTestId('search-hit-name').and(page.getByText(name, { exact: true })),
    });
  const marksIn = (result: Locator) => ({
    name: result.getByTestId('search-hit-name').locator('mark'),
    excerpt: result.getByTestId('search-hit-excerpt').locator('mark'),
  });
  return Object.assign(() => root, { hit, marksIn, locators, do: interactions });
}
