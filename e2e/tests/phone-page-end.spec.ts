import type { Locator } from '@playwright/test';
import { expect, mockCollection, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import { DESTINATION, START, VIA, openPlanner } from '../fixtures/planner-journeys';
import { accountWith, openTrip } from '../fixtures/trip-journeys';
import { FOUR_WEEKS } from '../fixtures/trips';
import { boxOf } from '../geometry';

// On a phone every page ends with its own content: no empty page can be scrolled up below it.

const idOf = (number: number) => `11111111-1111-4111-8111-${String(number).padStart(12, '0')}`;
const manyOf = <T>(make: (number: number) => T) =>
  Array.from({ length: 12 }, (_, number) => make(number));

const TOURS = manyOf((number) => mockTour({ id: idOf(number), name: `Ride ${number}` }));
const PLANS = manyOf((number) => mockPlan({ id: idOf(100 + number), name: `Plan ${number}` }));
const ALPS = mockCollection({ id: idOf(500), name: 'Alps', tourIds: [TOURS[0].id] });

staticTest.use({ viewport: { width: 412, height: 860 }, hasTouch: true });

/** Scrolls to the end; says how far the page goes on below the element. */
const pageBelow = (locator: Locator) =>
  locator.evaluate((element) => {
    const { scrollHeight } = document.documentElement;
    window.scrollTo(0, scrollHeight);
    return scrollHeight - window.scrollY - element.getBoundingClientRect().bottom;
  });

// The browser rounds the page's height to a whole pixel.
const expectEndOfPage = async (locator: Locator) =>
  expect(Math.abs(await pageBelow(locator))).toBeLessThan(1);

for (const { size, tours, plans } of [
  { size: 'long', tours: TOURS, plans: PLANS },
  { size: 'short', tours: TOURS.slice(0, 1), plans: PLANS.slice(0, 1) },
]) {
  staticTest.describe(`with ${size} lists`, () => {
    staticTest.use({ mockAccount: { tours, plans, collections: [ALPS] } });

    staticTest('both lists end the page, clear of the map button', async ({ on, page }) => {
      const { list, main, plans: planList, tabs } = on(page);
      await page.goto('/');

      await tabs.do.showPlanned();
      await expect(planList.row(plans[0].name)).toBeVisible();
      await expectEndOfPage(main.locators.sidebar);
      await tabs.do.showDone();
      await expect(list.locators.rows.first()).toBeVisible();
      await expectEndOfPage(main.locators.sidebar);
      const lastRow = await boxOf(list.locators.rows.last());
      const mapButton = await boxOf(main.locators.buttons.mobileMapFab);
      expect(lastRow.y + lastRow.height).toBeLessThanOrEqual(mapButton.y);
    });
  });
}

staticTest.describe('in a collection', () => {
  staticTest.use({ mockAccount: { tours: TOURS, collections: [ALPS] } });

  staticTest('the collection ends the page', async ({ on, page }) => {
    await page.goto('/');
    await on(page).collections.row(ALPS.name).click();
    await expect(on(page).collection()).toBeVisible();

    await expectEndOfPage(on(page).collection());
  });
});

staticTest.describe('in a trip', () => {
  staticTest.use({ mockAccount: accountWith(FOUR_WEEKS) });

  staticTest('the trip ends the page', async ({ on, page }) => {
    await openTrip(page, { on, trip: FOUR_WEEKS });
    await expect(on(page).trip()).toBeVisible();

    await expectEndOfPage(on(page).trip());
  });
});

staticTest('the questions of a new trip end the page', async ({ on, page }) => {
  await page.goto('/');
  await on(page).tabs.do.showPlanned();
  await on(page).tripImport.do.open();
  await expect(on(page).tripImport.locators.buttons.fromFile).toBeVisible();

  await expectEndOfPage(on(page).tripImport());
});

staticTest('the planner ends the page, with and without stops', async ({ on, page }) => {
  await openPlanner(page, on);
  await expectEndOfPage(on(page).planner());

  for (const spot of [START, VIA, DESTINATION]) await on(page).planner.do.tapMap(spot);
  await expect(on(page).planner.locators.result.root).toBeVisible();
  await expectEndOfPage(on(page).planner());
});
