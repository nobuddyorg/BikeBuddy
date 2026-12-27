import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { gate, messagesIn } from '../fixtures/planner-journeys';

// The phone layout opens on the list, its map hidden: the map data waits for the map (#580).

staticTest.use({
  viewport: { width: 390, height: 844 },
  mockAccount: {
    tours: [
      mockTour({
        id: '99999999-9999-4999-8999-999999999999',
        name: 'Other Tour',
        heatmapData: [
          [49.1, 11.5],
          [49.2, 11.6],
        ],
      }),
      mockTour({
        id: '88888888-8888-4888-8888-888888888888',
        name: 'Phone Tour',
        heatmapData: [
          [48.1, 11.5],
          [48.2, 11.6],
        ],
      }),
    ],
  },
});

staticTest('loads the map data only once the phone map is opened', async ({ on, page }) => {
  const mapRequests: string[] = [];
  await page.route('**/api/v1/map', async (route) => {
    mapRequests.push(route.request().url());
    await route.fallback();
  });

  await page.goto('/');
  await expect(on(page).list.locators.names).toHaveText(['Other Tour', 'Phone Tour']);
  await on(page).list.do.enterSelectMode();
  await on(page).list.row('Phone Tour').do.click();
  await expect(on(page).list.locators.selection.count).toHaveText('1 selected');
  await on(page).list.do.cancelSelect();
  await expect(on(page).list.locators.selection.bar).toBeHidden();
  expect(mapRequests).toEqual([]);

  await on(page).places.do.showMap();

  await expect(on(page).map()).toHaveAttribute('data-route-lines', '2');
  expect(mapRequests).toHaveLength(1);

  // Its own address, where the map is the place from the start.
  await page.reload();
  await expect(on(page).map()).toHaveAttribute('data-route-lines', '2');
});

staticTest.describe('without a tour', () => {
  staticTest.use({ mockAccount: { tours: [] } });

  staticTest('says so only once the tours have been answered', async ({ on, page }) => {
    const answer = gate();
    await page.route('**/api/v1/tours', async (route) => {
      await answer.opened;
      return route.fallback();
    });
    const { empty, emptyText, loading } = on(page).map.locators;
    await page.goto('/');
    await on(page).places.do.showMap();

    await expect(loading).toBeVisible();
    await expect(empty).toBeHidden();

    answer.open();

    await expect(loading).toBeHidden();
    await expect(emptyText).toHaveText(messagesIn('en')['map.emptyTitle']);
    await on(page).a11y.check('a map without tours');
  });
});
