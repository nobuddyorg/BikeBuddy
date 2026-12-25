import { Locator, Page } from '@playwright/test';

interface CollectionPanel {
  /** Points to self (the open collection). */
  (): Locator;
  /** The row of the tour with this name, a button that selects it. */
  tour(name: string): Locator;
  /** High-level interactions. */
  do: {
    close(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    title: Locator;
    dates: Locator;
    figures: Locator;
    description: Locator;
    cover: Locator;
    /** What saving has to say. */
    saveStatus: Locator;
    /** What a screen reader hears of a selection or a change. */
    status: Locator;
    loadError: Locator;
    empty: Locator;
    highlights: Locator;
    tours: Locator;
    buttons: {
      share: Locator;
      menu: Locator;
      edit: Locator;
      sortByDate: Locator;
      delete: Locator;
      retry: Locator;
      chooseHighlights: Locator;
      close: Locator;
    };
    /** The menu of the tour whose row or line was pressed. */
    tourMenu: {
      root: Locator;
      open: Locator;
      write: Locator;
      share: Locator;
      moveEarlier: Locator;
      moveLater: Locator;
      remove: Locator;
    };
  };
}

export function initCollectionPanel(page: Page): CollectionPanel {
  const root = page.locator('#collection-panel');
  const locators = {
    title: page.locator('#collection-title'),
    dates: page.locator('#collection-dates'),
    figures: page.locator('#collection-figures'),
    description: page.locator('#collection-description'),
    cover: page.locator('#collection-cover'),
    saveStatus: page.locator('#collection-save-status'),
    status: page.locator('#collection-status'),
    loadError: page.locator('#collection-load-error'),
    empty: page.locator('#collection-empty'),
    highlights: root.getByTestId('collection-highlight'),
    tours: root.getByTestId('collection-tour'),
    buttons: {
      share: page.locator('#btn-share-collection'),
      menu: page.locator('#btn-collection-menu'),
      edit: page.locator('#btn-edit-collection'),
      sortByDate: page.locator('#btn-sort-collection'),
      delete: page.locator('#btn-delete-collection'),
      retry: page.locator('#btn-retry-collection'),
      chooseHighlights: page.locator('#btn-choose-highlights'),
      close: page.locator('#btn-close-collection'),
    },
    tourMenu: {
      root: page.locator('#collection-tour-menu'),
      open: page.locator('#btn-collection-tour-open'),
      write: page.locator('#btn-collection-tour-write'),
      share: page.locator('#btn-collection-tour-share'),
      moveEarlier: page.locator('#btn-collection-tour-earlier'),
      moveLater: page.locator('#btn-collection-tour-later'),
      remove: page.locator('#btn-collection-tour-remove'),
    },
  };
  const tour = (name: string) => locators.tours.filter({ hasText: name });
  const interactions = {
    close: async () => locators.buttons.close.click(),
  };
  return Object.assign(() => root, { tour, locators, do: interactions });
}
