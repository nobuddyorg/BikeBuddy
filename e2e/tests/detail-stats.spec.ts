import { expect, mockTour, staticTest } from '../fixtures/api-mocks';

staticTest.use({
  mockAccount: {
    tours: [
      mockTour({
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Alpine Loop',
        distance: 42,
        elevationGain: 850,
        elevationLoss: 840,
        minElevation: 520,
        maxElevation: 1480,
        durationSeconds: 3 * 3600,
        movingSeconds: 2 * 3600 + 30 * 60,
        avgSpeed: 16.8,
      }),
      mockTour({ id: '22222222-2222-4222-8222-222222222222', name: 'Old Ride' }),
    ],
  },
});

staticTest('the detail panel shows every stat the tour has', async ({ on, page }) => {
  await page.goto('/');
  await on(page).list.row('Alpine Loop').do.click();
  const stats = on(page).detail.locators.stats;

  await expect(stats.movingTime).toHaveText('Moving time: 2 hrs 30 mins');
  await expect(stats.duration).toHaveText('3 hrs 0 mins');
  await expect(stats.averageSpeed).toHaveText('16.8 km/h');
  await expect(stats.elevationGain).toHaveText('Elevation gain: 850 m');
  await expect(stats.elevationLoss).toHaveText('840 m');
  await expect(stats.minElevation).toHaveText('520 m');
  await expect(stats.maxElevation).toHaveText('1,480 m');
  await on(page).a11y.check('detail panel with every stat');
});

staticTest('leaves out what is not known of a tour', async ({ on, page }) => {
  await page.goto('/');
  await on(page).list.row('Alpine Loop').do.click();
  await expect(on(page).detail.locators.stats.movingTime).toBeVisible();

  await on(page).list.row('Old Ride').do.click();
  const stats = on(page).detail.locators.stats;

  await expect(on(page).detail.locators.name).toHaveText('Old Ride');
  await expect(stats.distance).toBeVisible();
  await expect(stats.duration).toBeHidden();
  await expect(stats.movingTime).toBeHidden();
  await expect(stats.elevationLoss).toBeHidden();
  await expect(stats.minElevation).toBeHidden();
  await expect(stats.maxElevation).toBeHidden();
});
