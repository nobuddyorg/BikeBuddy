import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { boxOf } from '../geometry';

staticTest.use({
  mockAccount: {
    tours: [
      mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Alpine Loop', distance: 42 }),
      mockTour({ id: '22222222-2222-4222-8222-222222222222', name: 'Coastal Run', distance: 8 }),
    ],
  },
});

staticTest(
  'the ride statistics open over every tour, accessibly, and close',
  async ({ on, page }) => {
    await page.goto('/');
    await expect(on(page).main.locators.userMenu).toBeVisible();

    await on(page).main.do.openStats();

    await expect(on(page).modal.stats()).toBeVisible();
    await expect(on(page).modal.stats.locators.totalCount).toHaveText('2');
    await expect(on(page).modal.stats.locators.totalDistance).toContainText('50');
    await on(page).a11y.check('stats modal');

    await on(page).modal.stats.do.close();
    await expect(on(page).modal.stats()).toBeHidden();
  },
);

staticTest.describe('the longest ride row', () => {
  const LONG_NAME = 'Garmisch Eibsee '.repeat(13).trim();
  staticTest.use({
    viewport: { width: 1440, height: 900 },
    mockAccount: {
      tours: [
        mockTour({ id: '11111111-1111-4111-8111-111111111111', name: LONG_NAME, distance: 103 }),
        mockTour({ id: '22222222-2222-4222-8222-222222222222', name: 'Coastal Run', distance: 8 }),
      ],
    },
  });

  staticTest(
    'keeps its label apart from a long name, inside the dialog, and has no lone tile',
    async ({ on, page }) => {
      await page.goto('/');
      await on(page).main.do.openStats();
      const stats = on(page).modal.stats.locators;
      await expect(stats.longest.detail).toContainText('Garmisch Eibsee');

      const label = await boxOf(stats.longest.label);
      const detail = await boxOf(stats.longest.detail);
      const button = await boxOf(stats.longest.button);
      expect(detail.x - (label.x + label.width)).toBeGreaterThanOrEqual(8);
      expect(detail.x + detail.width).toBeLessThanOrEqual(button.x + button.width);

      // Five tiles: the last spans the row rather than sitting beside an empty cell.
      const first = await boxOf(stats.tiles.first());
      const last = await boxOf(stats.tiles.last());
      expect(last.width).toBeGreaterThan(first.width * 1.5);

      await stats.longest.button.click();
      await expect(on(page).detail.locators.name).toHaveText(LONG_NAME);
    },
  );

  staticTest('shows the distance first, where a phone cuts the name', async ({ on, page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    await on(page).main.do.openStats();

    await expect(on(page).modal.stats.locators.longest.detail).toHaveText(`103 km · ${LONG_NAME}`);
  });
});
