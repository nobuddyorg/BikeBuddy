import type { Page } from '@playwright/test';
import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { gate, messagesIn, planRouteFromHere } from '../fixtures/planner-journeys';

// The planner and some dialogs load once the tours are shown, or with the first tap on their button.

const english = messagesIn('en');
const RHINE = mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Rhine' });

staticTest.use({
  allowedConsoleErrors: {
    matching: [/ERR_FAILED .*\/ui\/(planner|uploadModal)\.js/, /dynamically imported module/],
  },
  mockAccount: { tours: [RHINE], plans: [] },
});

const keptPlan = (page: Page) => page.evaluate(() => sessionStorage.getItem('bb-unsaved-plan'));

/** Lets the screen's module fail; answers what ends that. */
async function breakModule(page: Page, name: string) {
  const url = `**/ui/${name}.js`;
  await page.route(url, (route) => route.abort());
  // The app shows the failure itself; unhandled, it would end the test.
  await page.addInitScript(() =>
    window.addEventListener('unhandledrejection', (event) => event.preventDefault()),
  );
  return () => page.unroute(url);
}

staticTest('the tours are there before the planner is', async ({ on, page }) => {
  const held = gate();
  await page.route('**/ui/planner.js', async (route) => {
    await held.opened;
    await route.fallback();
  });
  await page.goto('/');
  await expect(on(page).list.row(RHINE.name)()).toBeVisible();

  await on(page).planner.locators.buttons.open.click();
  await expect(on(page).planner()).toBeHidden();
  held.open();

  await expect(on(page).planner()).toBeVisible();
});

staticTest('a planner still loading does not open after a sign-out', async ({ on, page }) => {
  const held = gate();
  await page.route('**/ui/planner.js', async (route) => {
    await held.opened;
    await route.fallback();
  });
  await page.goto('/');
  await on(page).planner.locators.buttons.open.click();
  await on(page).main.do.logout();
  await expect(on(page).main.locators.buttons.login).toBeVisible();

  const loaded = page.waitForResponse('**/ui/planner.js');
  held.open();
  await loaded;
  await page.evaluate((url) => import(url), '/ui/planner.js');

  await expect(on(page).planner()).toBeHidden();
});

staticTest.describe('a screen that fails to load says so and opens at the next tap', () => {
  staticTest('planner', async ({ on, page }) => {
    const mend = await breakModule(page, 'planner');
    await page.goto('/');
    await on(page).planner.locators.buttons.open.click();
    await expect(on(page).main.locators.toasts).toHaveText(english['toast.unexpectedError']);
    await mend();
    await on(page).planner.do.open();
    await expect(on(page).planner()).toBeVisible();
  });

  staticTest('upload', async ({ on, page }) => {
    const mend = await breakModule(page, 'uploadModal');
    await page.goto('/');
    await on(page).main.locators.buttons.upload.click();
    await expect(on(page).main.locators.toasts).toHaveText(english['toast.unexpectedError']);
    await mend();
    await on(page).main.do.openUpload();
    await expect(on(page).modal.upload()).toBeVisible();
  });
});

staticTest('a kept plan that cannot be shown stays, and so do the tours', async ({ on, page }) => {
  await page.goto('/');
  await planRouteFromHere(page, on);
  const mend = await breakModule(page, 'planner');

  await page.reload();

  await expect(on(page).main.locators.toasts).toContainText(english['toast.unexpectedError']);
  await expect(on(page).list.row(RHINE.name)()).toBeVisible();
  expect(await keptPlan(page)).not.toBeNull();

  await mend();
  await page.reload();
  await expect(on(page).planner.locators.stops).toHaveCount(2);
});
