import type { Locator } from '@playwright/test';
import { expect, staticTest } from '../fixtures/api-mocks';
import { boxOf } from '../geometry';

// Whoever cannot read the current language has to reach their own, however low the window.

for (const viewport of [
  { width: 844, height: 390 },
  { width: 667, height: 375 },
  { width: 320, height: 256 },
]) {
  staticTest(
    `at ${viewport.width}×${viewport.height} the menu stays on screen, down to its last language`,
    async ({ on, page }) => {
      await page.setViewportSize(viewport);
      await page.goto('/');
      await on(page).main.do.openProfile();
      await on(page).modal.profile.do.openLanguageMenu();

      const { lang } = on(page).modal.profile.locators;
      const box = await boxOf(lang.menu);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);

      await lang.menu.hover();
      await page.mouse.wheel(0, 600);
      await expect(lang.option('pt')).toBeInViewport({ ratio: 1 });
      await lang.option('pt').click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'pt');
      await expect(on(page).modal.profile()).toBeVisible();
      await expect(lang.button).toBeFocused();
    },
  );
}

staticTest(
  'on a phone the languages are a sheet, which Back closes alone',
  async ({ on, page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await on(page).main.do.openProfile();
    await on(page).modal.profile.do.openLanguageMenu();

    const { lang } = on(page).modal.profile.locators;
    const box = await boxOf(lang.menu);
    expect([box.x, box.width, box.y + box.height]).toEqual([0, 390, 844]);
    await expect(lang.option('en')).toHaveAttribute('aria-current', 'true');
    expect((await boxOf(lang.option('pt'))).height).toBeGreaterThanOrEqual(52);
    await on(page).a11y.check('the languages on a phone');

    await page.goBack();

    await expect(lang.menu).toBeHidden();
    await expect(on(page).modal.profile()).toBeVisible();
  },
);

staticTest('the menu is set in the app’s own font', async ({ on, page }) => {
  await page.goto('/');
  await on(page).main.do.openProfile();
  await on(page).modal.profile.do.openLanguageMenu();

  const { lang } = on(page).modal.profile.locators;
  const fontOf = (locator: Locator) =>
    locator.evaluate((element) => getComputedStyle(element).fontFamily);
  expect(await fontOf(lang.option('en'))).toBe(await fontOf(lang.button));
});
