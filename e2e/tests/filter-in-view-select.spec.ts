import { expect, mockPlaces, mockTour, staticTest } from '../fixtures/api-mocks';

// The far tours are out of view once the rider has zoomed in on the two near ones.
const NEAR_TOURS = ['Near One', 'Near Two'];
// Past any zoom animation and the debounce after which the list follows the map.
const PAST_MAP_MOVE_MS = 1_000;

const tourAt = ({ name, latitude, index }: { name: string; latitude: number; index: number }) =>
  mockTour({
    id: `${index}0000000-0000-4000-8000-000000000000`,
    name,
    createdAt: `2026-06-0${9 - index}T08:00:00.000Z`,
    heatmapData: [
      [latitude, 10.5],
      [latitude + 0.01, 10.51],
    ],
  });

staticTest.use({
  mockAccount: {
    tours: [
      tourAt({ name: 'Near One', latitude: 48.55, index: 1 }),
      tourAt({ name: 'Near Two', latitude: 48.45, index: 2 }),
      tourAt({ name: 'Far North', latitude: 52.5, index: 3 }),
      tourAt({ name: 'Far South', latitude: 44.5, index: 4 }),
    ],
  },
});

staticTest('a phone turned while planning shows every tour after it', async ({ on, page }) => {
  await page.clock.install();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?inView=1');
  await on(page).planner.do.open();
  await page.setViewportSize({ width: 844, height: 390 });

  await on(page).planner.do.close();

  await expect(on(page).map()).toHaveAttribute('data-route-lines', '4');
  await page.clock.runFor(PAST_MAP_MOVE_MS);
  await expect(on(page).list.locators.names).toHaveCount(4);
});

staticTest.describe('zoomed in on some of the tours', () => {
  staticTest.beforeEach(async ({ on, page }) => {
    await page.clock.install();
    await page.goto('/');
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '4');
    await on(page).list.do.showOnlyToursInView();
    await on(page).map.do.zoomIn(3);
    await expect(on(page).list.locators.names).toHaveText(NEAR_TOURS);
    await on(page).list.do.enterSelectMode();
    await on(page).list.row('Near One').do.click();
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
  });

  staticTest('ticking a tour keeps the others in view listed', async ({ on, page }) => {
    await page.clock.runFor(PAST_MAP_MOVE_MS);
    await expect(on(page).list.locators.names).toHaveText(NEAR_TOURS);

    await on(page).list.row('Near Two').do.click();
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '2');
    await page.clock.runFor(PAST_MAP_MOVE_MS);

    await expect(on(page).list.locators.names).toHaveText(NEAR_TOURS);
  });

  staticTest('unticking the last tour lists no tour from out of view', async ({ on, page }) => {
    await on(page).list.row('Near One').do.click();
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '4');
    await page.clock.runFor(PAST_MAP_MOVE_MS);

    await expect(on(page).list.locators.names).toHaveText(NEAR_TOURS);
  });

  staticTest('leaving select mode lists no tour from out of view', async ({ on, page }) => {
    await on(page).list.do.cancelSelect();
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '4');
    await page.clock.runFor(PAST_MAP_MOVE_MS);

    await expect(on(page).list.locators.names).toHaveText(NEAR_TOURS);
  });

  staticTest('closing the planner keeps the others in view listed', async ({ on, page }) => {
    await on(page).planner.do.open();
    await on(page).planner.do.close();
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
    await page.clock.runFor(PAST_MAP_MOVE_MS);

    await expect(on(page).list.locators.names).toHaveText(NEAR_TOURS);
  });

  staticTest('planning elsewhere brings the map and its list back', async ({ on, page }) => {
    await mockPlaces(page);
    await on(page).planner.do.open();
    await on(page).planner.do.searchPlace('Rüdesheim');
    await on(page).planner.do.pickPlace(0);
    await page.clock.runFor(PAST_MAP_MOVE_MS);

    await on(page).planner.do.close();
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
    await page.clock.runFor(PAST_MAP_MOVE_MS);

    await expect(on(page).list.locators.names).toHaveText(NEAR_TOURS);
  });
});
