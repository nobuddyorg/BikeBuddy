import { expect, json, staticTest } from '../fixtures/api-mocks';
import { gate, messagesIn } from '../fixtures/planner-journeys';

const english = messagesIn('en');
const EXPORT_URL = '**/api/v1/me/export';

staticTest.beforeEach(async ({ on, page }) => {
  await page.goto('/');
  await expect(on(page).main.locators.userMenu).toBeVisible();
  await on(page).main.do.openProfile();
});

// A large account takes seconds, and the API refuses a second export meanwhile.
staticTest('a second press while the export runs asks only once', async ({ on, page }) => {
  const prepared = gate();
  let requests = 0;
  await page.route(EXPORT_URL, async (route) => {
    requests += 1;
    await prepared.opened;
    await json(route, { body: { tours: [], plans: [] } });
  });
  const downloadPromise = page.waitForEvent('download');

  await on(page).modal.profile.do.exportData();
  await on(page).modal.profile.do.exportData();
  prepared.open();

  expect((await downloadPromise).suggestedFilename()).toBe('bikebuddy-export.json');
  await expect(on(page).main.locators.toasts).toContainText([english['toast.exportDone']]);
  expect(requests).toBe(1);
});

staticTest.describe('an export the API refuses', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of 429 .*\/me\/export/] } });

  staticTest('says why and can be asked for again', async ({ on, page }) => {
    await page.route(EXPORT_URL, (route) =>
      json(route, { status: 429, body: { error: 'errors.exportRateLimited' } }),
    );
    await on(page).modal.profile.do.exportData();
    await expect(on(page).main.locators.alerts).toHaveText([english['errors.exportRateLimited']]);
    await page.route(EXPORT_URL, (route) => json(route, { body: { tours: [], plans: [] } }));
    const downloadPromise = page.waitForEvent('download');

    await on(page).modal.profile.do.exportData();

    expect((await downloadPromise).suggestedFilename()).toBe('bikebuddy-export.json');
  });
});
