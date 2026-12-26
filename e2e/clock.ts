import type { Page } from '@playwright/test';

/**
 * From now on time passes only as a test lets it, however long a busy machine takes. Needs an installed
 * clock, and stops animation frames too, so the map has to be still before.
 */
export async function stopClock(page: Page) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 1000);
}
