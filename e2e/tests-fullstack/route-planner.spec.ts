import { readFileSync } from 'node:fs';
import { PLANNED_ROUTE } from '../fixtures/api-responses';
import { expect, fullstackTest } from './fullstack-test';

fullstackTest.beforeEach(async ({ page }) => {
  // The host would ask the public routing server; the integration suite covers the handler.
  await page.route('**/api/v1/routes/plan', (route) => route.fulfill({ json: PLANNED_ROUTE }));
});

fullstackTest(
  'plan a round trip, download it and return to the open tour',
  async ({ on, page, seed }) => {
    await seed.tour({ name: 'Taunus Loop', time: '2026-06-01T10:00:00Z' });
    await page.goto('/');
    await on(page).list.row('Taunus Loop').do.click();
    const { locators } = on(page).planner;
    await on(page).planner.do.open();

    await on(page).planner.do.tapMap({ x: 0.3, y: 0.3 });
    await on(page).planner.do.tapMap({ x: 0.7, y: 0.6 });
    await on(page).planner.do.tapMap({ x: 0.5, y: 0.8 });
    await on(page).planner.do.moveStopUp(2);
    await on(page).planner.do.dragPin({ index: 0, dx: 20, dy: 20 });
    await on(page).planner.do.removeStop(1);
    await expect(locators.stops).toHaveCount(2);
    await on(page).planner.do.makeRoundTrip();
    await on(page).planner.do.limitMotorway(5);
    await expect(locators.result.distance).toHaveText(/km$/);

    const downloadPromise = page.waitForEvent('download');
    await on(page).planner.do.downloadGpx();
    const gpx = readFileSync(await (await downloadPromise).path(), 'utf8');
    expect(gpx.match(/<trkpt /g)).toHaveLength(PLANNED_ROUTE.points.length);

    await page.goBack();
    await expect(on(page).planner()).toBeHidden();
    await expect(on(page).detail.locators.name).toHaveText('Taunus Loop');
  },
);
