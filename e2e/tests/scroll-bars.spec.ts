import { expect, staticTest } from '../fixtures/api-mocks';
import { boxOf } from '../geometry';

// The bars of a mouse, which Playwright hides. A file of its own, as this needs another browser.

staticTest.use({
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
  viewport: { width: 1280, height: 720 },
});

staticTest('they are thin, and nothing moves when one comes', async ({ on, page }) => {
  await page.goto('/');
  await on(page).places.do.start('planRoute');
  const planner = on(page).planner();
  const { options } = on(page).planner.locators;
  const barWidth = () =>
    planner.evaluate((panel: HTMLElement) => panel.offsetWidth - panel.clientWidth);
  await expect(planner).toBeVisible();
  const { width } = await boxOf(options);
  await options.locator('summary').click();
  // Short enough that it scrolls now.
  await page.setViewportSize({ width: 1280, height: 420 });
  await expect
    .poll(() => planner.evaluate((panel) => panel.scrollHeight - panel.clientHeight))
    .toBeGreaterThan(0);
  expect((await boxOf(options)).width).toBe(width);
  expect(await barWidth()).toBeGreaterThan(1);
  expect(await barWidth()).toBeLessThanOrEqual(12);
});
