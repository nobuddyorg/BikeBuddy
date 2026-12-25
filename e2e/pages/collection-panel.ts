import { expect, Locator, Page } from '@playwright/test';
import { boxOf } from '../geometry';
import { initConfirmModal } from './confirm-modal';
import { touchGesture } from './touch-gesture';

interface TourMove {
  from: number;
  to: number;
}

const DRAG_STEPS = 8;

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
    /** Answers the question as well. */
    delete(): Promise<void>;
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
    cover: Locator;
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
    grips: Locator;
    /** What is written about the tours, one block for each that has something. */
    written: Locator;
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
  const list = page.locator('#collection-tour-list');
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
    photos: root.getByTestId('collection-photo'),
    stars: root.getByTestId('highlight-star'),
    tours: root.getByTestId('collection-tour'),
    grips: root.getByTestId('collection-tour-grip'),
    written: root.getByTestId('collection-tour-written'),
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
  const more = (name: string) =>
    root
      .getByRole('listitem')
      .filter({ has: page.getByTestId('collection-tour').filter({ hasText: name }) })
      .getByTestId('collection-tour-more');

  const middleOf = async (locator: Locator) => {
    const { x, y, width, height } = await boxOf(locator);
    return { x: x + width / 2, y: y + height / 2 };
  };
  const dragPath = async ({ from, to }: TourMove) => {
    await locators.grips.nth(from).scrollIntoViewIfNeeded();
    return {
      start: await middleOf(locators.grips.nth(from)),
      end: await middleOf(locators.tours.nth(to)),
    };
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
    delete: async () => {
      await locators.buttons.menu.click();
      await locators.buttons.delete.click();
      await initConfirmModal(page).do.confirm();
    },
    dragTour: async (move: TourMove) => {
      const { start, end } = await dragPath(move);
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(start.x, end.y, { steps: DRAG_STEPS });
      await page.mouse.up();
      // Until then the next click is taken for the release's own.
      await expect(list).not.toHaveAttribute('data-click-guard');
    },
    touchDragTour: async (move: TourMove) => {
      const { start, end } = await dragPath(move);
      await touchGesture(page, async (send) => {
        await send({ type: 'touchStart', at: start });
        for (let step = 1; step <= DRAG_STEPS; step++) {
          const y = start.y + ((end.y - start.y) * step) / DRAG_STEPS;
          await send({ type: 'touchMove', at: { x: start.x, y } });
        }
        await send({ type: 'touchEnd' });
      });
    },
  };
  return Object.assign(() => root, { tour, more, locators, do: interactions });
}
