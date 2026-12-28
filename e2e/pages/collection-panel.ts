import { expect, Locator, Page } from '@playwright/test';
import { initConfirmModal } from './confirm-modal';
import { dragRow, touchDragRow } from './row-drag';

interface TourMove {
  from: number;
  to: number;
}

interface CollectionPanel {
  /** Points to self (the open collection). */
  (): Locator;
  /** The row of the tour with this name, a button that selects it. */
  tour(name: string): Locator;
  /** The button at the end of that row, which opens the menu of the tour. */
  more(name: string): Locator;
  /** High-level interactions. */
  do: {
    close(): Promise<void>;
    /** Opens the menu of this tour by the button in its row. */
    openTourMenu(name: string): Promise<void>;
    edit(): Promise<void>;
    /** Opens the picture among all there is to share. */
    sharePicture(): Promise<void>;
    /** Answers the question as well. */
    delete(): Promise<void>;
    /** Puts it into the archive, which closes it. */
    archive(): Promise<void>;
    /** By the grips, with the mouse. */
    dragTour(move: TourMove): Promise<void>;
    /** The same with a finger, which needs `hasTouch`. */
    touchDragTour(move: TourMove): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    title: Locator;
    dates: Locator;
    figures: Locator;
    description: Locator;
    /** How far it is ridden, as a bar and in words. */
    progress: Locator;
    /** What saving has to say. */
    saveStatus: Locator;
    /** What a screen reader hears of a selection or a change. */
    status: Locator;
    loadError: Locator;
    empty: Locator;
    highlights: Locator;
    /** The photos of the highlights as buttons, which open them. */
    photos: Locator;
    stars: Locator;
    tours: Locator;
    /** Each with its menu and what is written about it. */
    rows: Locator;
    grips: Locator;
    /** What is written about the tours, one block for each that has something. */
    written: Locator;
    /** What fills it by itself, in words. */
    rule: Locator;
    buttons: {
      /** "Add tours", planned ones too. */
      add: Locator;
      share: Locator;
      menu: Locator;
      edit: Locator;
      sortByDate: Locator;
      archive: Locator;
      delete: Locator;
      retry: Locator;
      chooseHighlights: Locator;
      chooseCover: Locator;
      close: Locator;
    };
    /** The menu of the tour whose row or line was pressed. */
    tourMenu: {
      root: Locator;
      open: Locator;
      /** Only of a planned route. */
      ridden: Locator;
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
  const list = page.locator('#collection-tour-list');
  const locators = {
    title: page.locator('#collection-title'),
    dates: page.locator('#collection-dates'),
    figures: page.locator('#collection-figures'),
    description: page.locator('#collection-description'),
    progress: page.locator('#collection-progress'),
    saveStatus: page.locator('#collection-save-status'),
    status: page.locator('#collection-status'),
    loadError: page.locator('#collection-load-error'),
    empty: page.locator('#collection-empty'),
    highlights: root.getByTestId('collection-highlight'),
    photos: root.getByTestId('collection-photo'),
    stars: root.getByTestId('highlight-star'),
    tours: root.getByTestId('collection-tour'),
    rows: page.locator('#collection-tour-list > li'),
    grips: root.getByTestId('collection-tour-grip'),
    written: root.getByTestId('collection-tour-written'),
    rule: page.locator('#collection-rule-text'),
    buttons: {
      add: page.locator('#btn-add-items'),
      share: page.locator('#btn-take-along'),
      menu: page.locator('#btn-collection-menu'),
      chooseCover: page.locator('#btn-choose-cover'),
      edit: page.locator('#btn-edit-collection'),
      sortByDate: page.locator('#btn-sort-collection'),
      archive: page.locator('#btn-archive-collection'),
      delete: page.locator('#btn-delete-collection'),
      retry: page.locator('#btn-retry-collection'),
      chooseHighlights: page.locator('#btn-choose-highlights'),
      close: page.locator('#btn-close-collection'),
    },
    tourMenu: {
      root: page.locator('#collection-tour-menu'),
      open: page.locator('#btn-collection-tour-open'),
      ridden: page.locator('#btn-collection-tour-ridden'),
      write: page.locator('#btn-collection-tour-write'),
      share: page.locator('#btn-collection-tour-share'),
      moveEarlier: page.locator('#btn-collection-tour-earlier'),
      moveLater: page.locator('#btn-collection-tour-later'),
      remove: page.locator('#btn-collection-tour-remove'),
    },
  };
  const tour = (name: string) => locators.tours.filter({ hasText: name });
  const more = (name: string) =>
    root
      .getByRole('listitem')
      .filter({ has: page.getByTestId('collection-tour').filter({ hasText: name }) })
      .getByTestId('collection-tour-more');

  const dragOf = ({ from, to }: TourMove) => ({
    grip: locators.grips.nth(from),
    // The whole row: a text below its name counts too.
    target: locators.tours.nth(to).locator('xpath=ancestor::li[1]'),
  });

  // They are read once in sight; if that fails, their place goes and moves the end of the page.
  const readHeights = async () => {
    const heights = page.locator('#heights');
    if (!(await heights.isVisible())) return;
    await heights.scrollIntoViewIfNeeded();
    await expect(heights.locator('#heights-chart:empty').filter({ visible: true })).toHaveCount(0);
  };

  const interactions = {
    close: async () => locators.buttons.close.click(),
    openTourMenu: async (name: string) => {
      await more(name).click();
      await expect(locators.tourMenu.root).toBeVisible();
    },
    edit: async () => {
      await locators.buttons.menu.click();
      await locators.buttons.edit.click();
    },
    sharePicture: async () => {
      await locators.buttons.share.click();
      await page.locator('#btn-take-picture').click();
    },
    delete: async () => {
      await locators.buttons.menu.click();
      await locators.buttons.delete.click();
      await initConfirmModal(page).do.confirm();
    },
    archive: async () => {
      await locators.buttons.menu.click();
      await locators.buttons.archive.click();
    },
    dragTour: async (move: TourMove) => {
      await readHeights();
      await dragRow(page, { list, ...dragOf(move) });
    },
    touchDragTour: async (move: TourMove) => {
      await readHeights();
      await touchDragRow(page, dragOf(move));
    },
  };
  return Object.assign(() => root, { tour, more, locators, do: interactions });
}
