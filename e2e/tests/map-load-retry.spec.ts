import { expect, json, mockTour, staticTest } from '../fixtures/api-mocks';
import { boxOf } from '../geometry';
import { messagesIn } from '../fixtures/planner-journeys';

const messages = messagesIn('en');

staticTest.use({
  allowedConsoleErrors: {
    matching: [/status of (429|503)/, /GET \/api\/v1\/map answered (429|503)/],
  },
  mockAccount: {
    tours: [
      mockTour({
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Alpine Loop',
        heatmapData: [
          [48.1, 11.5],
          [48.2, 11.6],
        ],
      }),
      mockTour({
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Coastal Run',
        heatmapData: [
          [48.3, 11.8],
          [48.4, 11.9],
        ],
      }),
    ],
  },
});

staticTest.describe('when the map data fails to load but the tours do not', () => {
  let mapFailing = true;
  let mapRequests = 0;

  staticTest.beforeEach(async ({ page }) => {
    mapFailing = true;
    mapRequests = 0;
    await page.route('**/api/v1/map', (route) => {
      mapRequests++;
      return mapFailing
        ? route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
        : route.fallback();
    });
    await page.goto('/');
  });

  staticTest('says the map failed, not that there are no tours', async ({ on, page }) => {
    await expect(on(page).map.locators.loadError).toBeVisible();
    await expect(on(page).map.locators.empty).toBeHidden();
    await expect(on(page).list.row('Alpine Loop')()).toBeVisible();
  });

  staticTest(
    'asks again on the next redraw instead of caching the failure',
    async ({ on, page }) => {
      await expect(on(page).map.locators.loadError).toBeVisible();
      const failedRequests = mapRequests;
      mapFailing = false;

      await on(page).list.row('Alpine Loop').do.click();
      await expect(on(page).detail.locators.name).toHaveText('Alpine Loop');
      await on(page).detail.do.close();

      await expect(on(page).map.locators.loadError).toBeHidden();
      await expect(on(page).map.locators.empty).toBeHidden();
      expect(mapRequests).toBeGreaterThan(failedRequests);
    },
  );

  staticTest('says why once the rider has loaded the map too often', async ({ on, page }) => {
    const { loadError } = on(page).map.locators;
    await expect(loadError).toBeVisible();
    await expect(loadError).not.toContainText(messages['errors.mapRateLimited']);
    await page.route('**/api/v1/map', (route) =>
      json(route, { status: 429, body: { error: 'errors.mapRateLimited' } }),
    );

    await on(page).map.do.retryLoad();

    await expect(loadError).toContainText(messages['errors.mapRateLimited']);
    await on(page).a11y.check('map refused for too many loads');
  });

  staticTest('recovers through the retry button', async ({ on, page }) => {
    await expect(on(page).map.locators.loadError).toBeVisible();
    mapFailing = false;

    await on(page).map.do.retryLoad();

    await expect(on(page).map.locators.loadError).toBeHidden();
    await expect(on(page).map.locators.empty).toBeHidden();
  });

  staticTest('opening a tour takes the error off its route', async ({ on, page }) => {
    await expect(on(page).map.locators.loadError).toBeVisible();

    await on(page).list.row('Alpine Loop').do.click();

    await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
    await expect(on(page).map.locators.loadError).toBeHidden();
  });

  staticTest.describe('on a phone', () => {
    staticTest.use({ viewport: { width: 390, height: 844 } });

    staticTest('the retry button loads the routes too', async ({ on, page }) => {
      await on(page).main.do.openMobileMap();
      await expect(on(page).map.locators.loadError).toBeVisible();
      mapFailing = false;

      await on(page).map.do.retryLoad();

      await expect(on(page).map()).toHaveAttribute('data-route-lines', '2');
      await expect(on(page).map.locators.loadError).toBeHidden();
    });
  });

  staticTest.describe('on a phone held sideways', () => {
    staticTest.use({ viewport: { width: 844, height: 390 } });

    staticTest('the reason leaves the controls of the map free', async ({ on, page }) => {
      const { loadErrorCard, pane, zoomControl } = on(page).map.locators;
      await page.route('**/api/v1/map', (route) =>
        json(route, { status: 429, body: { error: 'errors.mapRateLimited' } }),
      );
      await on(page).map.do.retryLoad();
      await expect(loadErrorCard).toContainText(messages['errors.mapRateLimited']);

      const [card, map] = [await boxOf(loadErrorCard), await boxOf(pane)];
      const zoom = await boxOf(zoomControl);
      expect(card.x).toBeGreaterThanOrEqual(zoom.x + zoom.width);
      expect(card.x + card.width).toBeLessThanOrEqual(map.x + map.width - 16);
      expect(card.y).toBeGreaterThanOrEqual(map.y);
      expect(card.y + card.height).toBeLessThanOrEqual(map.y + map.height);
    });
  });
});
