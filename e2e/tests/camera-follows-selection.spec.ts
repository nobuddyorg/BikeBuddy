import type { Page } from '@playwright/test';
import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { gate, type On } from '../fixtures/planner-journeys';

// The map shows the tour picked last, whatever still runs or arrives.

const TOUR_A_ID = '11111111-1111-4111-8111-111111111111';
const TINY_TOUR_ID = '22222222-2222-4222-8222-222222222222';

staticTest.use({
  mockAccount: {
    tours: [
      mockTour({
        id: TOUR_A_ID,
        name: 'Camera Tour A',
        createdAt: '2026-06-02T08:00:00.000Z',
        heatmapData: [
          [48.1, 11.5],
          [48.11, 11.51],
        ],
      }),
      mockTour({
        id: TINY_TOUR_ID,
        name: 'Camera Tour Tiny',
        createdAt: '2026-06-01T08:00:00.000Z',
        // Inside A: Leaflet animates a zoom only when the new centre is near the current one.
        heatmapData: [
          [48.105, 11.505],
          [48.106, 11.506],
        ],
      }),
    ],
  },
});

// Leaflet ignores a new view while a zoom animation runs; the app applies the latest one after it.
staticTest(
  'a tour picked while the camera still zooms to another one ends in view',
  async ({ on, page }) => {
    const map = on(page).map();
    await page.goto('/');
    await on(page).list.row('Camera Tour A').do.click();
    await expect(on(page).detail.locators.name).toHaveText('Camera Tour A');
    await expect(map).not.toHaveAttribute('data-zooming');
    const tourAZoom = await map.getAttribute('data-zoom');

    // The tiny tour zooms in further; picking A again as its panel opens lands mid-animation.
    await on(page).list.row('Camera Tour Tiny').do.click();
    await expect(on(page).detail.locators.name).toHaveText('Camera Tour Tiny');
    await on(page).list.row('Camera Tour A').do.click();
    await expect(on(page).detail.locators.name).toHaveText('Camera Tour A');

    await expect(map).not.toHaveAttribute('data-zooming');
    await expect(map).toHaveAttribute('data-zoom', tourAZoom ?? '');
  },
);

staticTest.describe('while the routes of every tour are still loading', () => {
  const routes = { arrive: () => {}, requested: 0 };

  staticTest.beforeEach(async ({ page }) => {
    const { open, opened } = gate();
    routes.arrive = open;
    routes.requested = 0;
    await page.route('**/api/v1/map', async (route) => {
      routes.requested++;
      await opened;
      return route.fallback();
    });
  });

  async function zoomOnOneTour(page: Page, on: On) {
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
    return on(page).map.do.settle();
  }

  async function expectAloneAfterArrival(page: Page, on: On) {
    const zoom = await zoomOnOneTour(page, on);

    const arrival = page.waitForEvent('requestfinished', {
      predicate: (request) => request.url().endsWith('/api/v1/map'),
    });
    routes.arrive();
    await arrival;

    expect(await on(page).map.do.settle()).toBe(zoom);
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
  }

  staticTest('a tour picked from the list keeps the map', async ({ on, page }) => {
    await page.goto('/');
    await on(page).list.row('Camera Tour Tiny').do.click();

    await expectAloneAfterArrival(page, on);
    await expect(on(page).detail.locators.name).toHaveText('Camera Tour Tiny');
  });

  staticTest('so does one picked after closing another', async ({ on, page }) => {
    await page.goto('/');
    await on(page).list.row('Camera Tour A').do.click();
    const zoomOnA = await zoomOnOneTour(page, on);
    await on(page).detail.do.close();
    await on(page).list.row('Camera Tour Tiny').do.click();
    await expect(on(page).map()).not.toHaveAttribute('data-zoom', zoomOnA);

    await expectAloneAfterArrival(page, on);
    await expect(on(page).detail.locators.name).toHaveText('Camera Tour Tiny');
  });

  staticTest('the tour in the address is on the map at once', async ({ on, page }) => {
    await page.goto(`/#/tour/${TOUR_A_ID}`);

    await expect(on(page).detail.locators.name).toHaveText('Camera Tour A');
    await expect(on(page).map.locators.loading).toBeHidden();
    await expectAloneAfterArrival(page, on);

    await on(page).detail.do.close();
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '2');
    expect(routes.requested).toBe(1);
  });

  staticTest('the tour in the address does not replace the one picked', async ({ on, page }) => {
    await page.goto(`/#/tour/${TOUR_A_ID}`);
    const zoomOnA = await zoomOnOneTour(page, on);
    await on(page).list.row('Camera Tour Tiny').do.click();
    await expect(on(page).map()).not.toHaveAttribute('data-zoom', zoomOnA);

    await expectAloneAfterArrival(page, on);

    await expect(on(page).detail.locators.name).toHaveText('Camera Tour Tiny');
    await expect(page).toHaveURL(new RegExp(`/tour/${TINY_TOUR_ID}`));
  });
});
