import type { Page } from '@playwright/test';
import { expect, staticTest } from '../fixtures/api-mocks';
import { accountWith, dayOf, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { TWELVE_DAYS, WEEKEND } from '../fixtures/trips';

// Planning on a phone: everything within reach of a finger and nothing beside the page, down to the
// narrowest one.

const ALL = accountWith(WEEKEND, TWELVE_DAYS);
const PHONE = { width: 390, height: 844 };
const NARROW = { width: 320, height: 700 };
const FINGER_PX = 44;

/** What sticks out of the page, or is too small to be hit with a finger. */
const outOfReach = (page: Page) =>
  page.evaluate((fingerPx) => {
    const nameOf = (element: Element) =>
      `${element.getAttribute('data-testid') ?? element.id}: ${element.textContent?.trim().slice(0, 30)}`;
    const shown = [...document.querySelectorAll('#trip-panel :is(button, select, input, summary)')]
      .filter((element) => element.checkVisibility({ visibilityProperty: true }))
      // The whole line of a checkbox can be tapped.
      .map((element) => (element.matches('[type=checkbox]') ? element.closest('label')! : element));
    const boxes = shown.map((element) => ({
      name: nameOf(element),
      box: element.getBoundingClientRect(),
    }));
    return {
      wider: document.documentElement.scrollWidth > window.innerWidth,
      beside: boxes
        .filter(({ box }) => box.left < 0 || box.right > window.innerWidth)
        .map(({ name }) => name),
      small: boxes
        .filter(({ box }) => Math.round(Math.min(box.width, box.height)) < fingerPx)
        .map(({ name }) => name),
    };
  }, FINGER_PX);

for (const viewport of [PHONE, NARROW]) {
  staticTest.describe(`${viewport.width} pixels wide`, () => {
    staticTest.use({ mockAccount: ALL, viewport, hasTouch: true });

    staticTest('has everything in reach', async ({ on, page }) => {
      const nothing = { wider: false, beside: [], small: [] };
      await openTrip(page, { on, trip: TWELVE_DAYS });
      const day = on(page).tripDay(10);
      await day.do.toggle();
      await day.do.openRoads();
      expect(await outOfReach(page)).toEqual(nothing);
      await on(page).tripNight(2).locators.hotel.tap();
      await expect(on(page).tripNight(2).locators.details).toBeVisible();
      expect(await outOfReach(page)).toEqual(nothing);
    });

    staticTest('keeps an opened day below the map', async ({ on, page }) => {
      await openTrip(page, { on, trip: TWELVE_DAYS });
      const { head } = on(page).tripDay(9).locators;
      await head.tap();
      await expect(head).toHaveAttribute('aria-expanded', 'true');
      await expect(head).toBeInViewport({ ratio: 1 });
      const [map, day] = await Promise.all([on(page).map(), head].map((one) => one.boundingBox()));
      expect(day!.y).toBeGreaterThanOrEqual(map!.y + map!.height);
    });
  });
}

staticTest.describe('with a finger', () => {
  staticTest.use({ mockAccount: ALL, viewport: PHONE, hasTouch: true });

  staticTest('drags a day by its grip', async ({ collectionApi, on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    await on(page).tripDay(1).do.touchDragTo(on(page).tripDay(2)());
    await expect
      .poll(() => storedTrip(collectionApi, WEEKEND).days.map(({ id }) => id))
      .toEqual([2, 1, 3].map((number) => dayOf(WEEKEND, number).id));
  });

  staticTest('moves and takes back without dragging', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { main, trip } = on(page);
    await on(page).tripDay(3).locators.menuButton.tap();
    await on(page).tripDay(3).entry('delete').tap();
    await expect(trip.locators.days).toHaveCount(2);
    await main.locators.toastActions.tap();
    await expect(trip.locators.days).toHaveCount(3);
  });
});
