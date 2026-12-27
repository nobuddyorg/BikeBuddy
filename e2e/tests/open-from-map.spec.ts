import type { Page } from '@playwright/test';
import { expect, json, mockTour, staticTest } from '../fixtures/api-mocks';
import { tourDetail } from '../fixtures/api-responses';
import { gate, type On } from '../fixtures/planner-journeys';

// A line on the map tells which tour it is: a tap opens that tour.

const NORTH = 'Northern Ridge';
const SOUTH = 'Southern Ridge';
const FAR_SOUTH = 'Lake Shore';
const FAR_SOUTH_ID = '33333333-3333-4333-8333-333333333333';

// A tap waits this long for a second one.
const PAST_DOUBLE_TAP_MS = 1000;
// The signed photo URLs of the map's answer are taken for expired by then.
const MAP_ANSWER_AGED_MS = 46 * 60_000;

const lineAt = (latitude: number): [number, number][] => [
  [latitude, 8],
  [latitude, 9],
  [latitude, 10],
];

const LAKE_TOUR = mockTour({
  id: FAR_SOUTH_ID,
  name: FAR_SOUTH,
  heatmapData: lineAt(49.8),
});

// The ridges run a few pixels apart, within a finger's width of each other.
staticTest.use({
  mockAccount: {
    tours: [
      mockTour({
        id: '11111111-1111-4111-8111-111111111111',
        name: NORTH,
        heatmapData: lineAt(50.015),
      }),
      mockTour({
        id: '22222222-2222-4222-8222-222222222222',
        name: SOUTH,
        heatmapData: lineAt(50),
      }),
      LAKE_TOUR,
    ],
  },
});

async function selectBothRidges(page: Page, on: On) {
  await on(page).list.do.enterSelectMode();
  await on(page).list.row(NORTH).do.click();
  await on(page).list.row(SOUTH).do.click();
  await expect(on(page).map()).toHaveAttribute('data-route-lines', '2');
}

staticTest.describe('on a desktop', () => {
  staticTest.beforeEach(async ({ on, page }) => {
    await page.goto('/');
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '3');
  });

  for (const { end, name } of [
    { end: 'north', name: NORTH },
    { end: 'south', name: SOUTH },
  ] as const) {
    staticTest(`the ${end} one of two close lines opens its own tour`, async ({ on, page }) => {
      await selectBothRidges(page, on);

      await on(page).map.do.clickLine(end);

      await expect(on(page).detail.locators.name).toHaveText(name);
      await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
    });
  }

  staticTest('the selection is on the map again after the tour', async ({ on, page }) => {
    await selectBothRidges(page, on);
    await on(page).map.do.clickLine('north');
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');

    await on(page).detail.do.close();

    await expect(on(page).map()).toHaveAttribute('data-route-lines', '2');
  });

  staticTest('a double click zooms in and opens nothing', async ({ on, page }) => {
    const overview = Number(await on(page).map.do.settle());
    await page.clock.install();

    await on(page).map.do.doubleClickLine('south');
    await page.clock.runFor(PAST_DOUBLE_TAP_MS);

    await expect(on(page).map()).toHaveAttribute('data-zoom', String(overview + 1));
    await expect(on(page).detail()).toBeHidden();
  });

  staticTest('a line still opens its tour once that got its track again', async ({ on, page }) => {
    const detail = gate();
    await page.route(`**/api/v1/tours/${FAR_SOUTH_ID}`, async (route) => {
      await detail.opened;
      return json(route, { body: tourDetail({ ...LAKE_TOUR, name: 'Renamed elsewhere' }) });
    });
    await on(page).list.row(FAR_SOUTH).do.click();
    await on(page).detail.do.close();
    detail.open();
    await expect(on(page).list.row('Renamed elsewhere')()).toBeVisible();

    await on(page).map.do.clickLine('south');

    await expect(on(page).detail.locators.name).toHaveText('Renamed elsewhere');
  });

  staticTest('a selection drawn late leaves the map to the open tour', async ({ on, page }) => {
    const routes = gate();
    const spot = await on(page).map.do.lineSpot('south');
    await page.route('**/api/v1/map', async (route) => {
      await routes.opened;
      return route.fallback();
    });
    await page.clock.install();
    await page.clock.fastForward(MAP_ANSWER_AGED_MS);
    await on(page).list.do.enterSelectMode();
    await on(page).list.row(NORTH).do.click();
    await on(page).list.row(SOUTH).do.click();
    await page.mouse.click(spot.x, spot.y);
    await page.clock.runFor(PAST_DOUBLE_TAP_MS);
    await expect(on(page).detail.locators.name).toHaveText(FAR_SOUTH);
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
    const zoom = await on(page).map.do.settle();

    const arrival = page.waitForEvent('requestfinished', (request) =>
      request.url().endsWith('/api/v1/map'),
    );
    routes.open();
    await arrival;

    expect(await on(page).map.do.settle()).toBe(zoom);
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
  });

  staticTest('the line of the open tour leaves it open', async ({ on, page }) => {
    await on(page).map.do.clickLine('south');
    await expect(on(page).detail.locators.name).toHaveText(FAR_SOUTH);
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
    await on(page).detail.locators.buttons.menu.focus();
    await page.clock.install();

    await on(page).map.do.clickLine('south');
    await page.clock.runFor(PAST_DOUBLE_TAP_MS);

    await expect(on(page).detail.locators.name).toHaveText(FAR_SOUTH);
    await expect(on(page).detail.locators.name).not.toBeFocused();
  });

  staticTest('on the enlarged map the tour opens with its panel', async ({ on, page }) => {
    await on(page).main.do.toggleSidebar();

    await on(page).map.do.clickLine('south');

    await expect(on(page).detail()).toBeVisible();
    await expect(on(page).detail.locators.name).toHaveText(FAR_SOUTH);
    await expect(on(page).main.locators.buttons.mapExpand).toHaveAccessibleName('Expand map');
  });

  staticTest('in the planner a tap there adds a stop', async ({ on, page }) => {
    const spot = await on(page).map.do.lineSpot('south');
    await on(page).planner.do.open();
    await page.clock.install();

    await page.mouse.click(spot.x, spot.y);
    await page.clock.runFor(PAST_DOUBLE_TAP_MS);

    await expect(on(page).planner.locators.stops).toHaveCount(1);
    await expect(on(page).detail()).toBeHidden();
  });
});

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  staticTest('a tap on the full-screen map opens the tour', async ({ on, page }) => {
    await page.goto('/');
    await on(page).places.do.showMap();
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '3');

    await on(page).map.do.touchLine('south');

    await expect(on(page).detail()).toBeVisible();
    await expect(on(page).detail.locators.name).toHaveText(FAR_SOUTH);
    await expect(page).toHaveURL(/\/tour\/33333333/);
    await page.goBack();
    await expect(on(page).detail()).toBeHidden();
    // Back on the map it was tapped on, and from there to the list.
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '3');
    await page.goBack();
    await expect(on(page).list.row(FAR_SOUTH)()).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL('about:blank');
  });
});
