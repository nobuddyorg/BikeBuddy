import { expect, fullstackTest } from './fullstack-test';

// What the app shows of all stored tours together: their routes on the map and their statistics.

const NORTH: [number, number][] = [
  [48.2, 11.4],
  [48.2, 11.5],
  [48.2, 11.6],
];
const SOUTH: [number, number][] = [
  [48.1, 11.4],
  [48.1, 11.5],
];

fullstackTest.beforeEach(async ({ seed }) => {
  await seed.tour({ name: 'Northern Ridge', time: '2026-06-01T10:00:00Z', points: NORTH });
  await seed.tour({ name: 'Southern Ridge', time: '2025-06-01T10:00:00Z', points: SOUTH });
});

fullstackTest('a tap on a route opens the tour it was recorded on', async ({ on, page }) => {
  await page.goto('/');
  await expect(on(page).map()).toHaveAttribute('data-route-lines', '2');

  await on(page).map.do.clickLine('south');

  await expect(on(page).detail.locators.name).toHaveText('Southern Ridge');
  await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
});

fullstackTest('the statistics count every tour and lead to the longest', async ({ on, page }) => {
  const { stats } = on(page).modal;
  await page.goto('/');
  await expect(on(page).list.locators.names).toHaveCount(2);

  await on(page).main.do.openStats();

  await expect(stats.locators.figures).toContainText('2 tours');
  await expect(stats.locators.longest.detail).toContainText('Northern Ridge');
  await stats.locators.longest.button.click();
  await expect(on(page).detail.locators.name).toHaveText('Northern Ridge');
});
