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
    await expect(on(page).modal.stats.locators.figures).toHaveText('50 km · 2 rides · Avg 25 km');
    await on(page).a11y.check('stats modal');

    await on(page).modal.stats.do.close();
    await expect(on(page).modal.stats()).toBeHidden();
  },
);

staticTest('a year of the statistics opens its page, and Back leads out of it', async ({
  on,
  page,
}) => {
  await page.goto('/');
  await on(page).main.do.openStats();
  const { years } = on(page).modal.stats.locators;
  await expect(years).toHaveText([/2026.*50 km · 2 rides/]);

  await years.first().click();

  await expect(on(page).collection.locators.title).toHaveText('2026');
  await expect(on(page).modal.stats()).toBeHidden();
  await page.goBack();
  await expect(on(page).list.locators.rows).toHaveCount(2);
});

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
    'keeps its label apart from a long name, inside the dialog',
    async ({ on, page }) => {
      await page.goto('/');
      await on(page).main.do.openStats();
      const stats = on(page).modal.stats.locators;
      await expect(stats.longest.detail).toContainText('Garmisch Eibsee');

      const label = await boxOf(stats.longest.label);
      const detail = await boxOf(stats.longest.detail);
      const button = await boxOf(stats.longest.button);
      expect(detail.y).toBeGreaterThanOrEqual(label.y + label.height);
      expect(detail.x + detail.width).toBeLessThanOrEqual(button.x + button.width);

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
