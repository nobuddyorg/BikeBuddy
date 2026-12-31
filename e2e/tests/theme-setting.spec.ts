import { expect, staticTest } from '../fixtures/api-mocks';

// The theme is a choice of this device (ui/theme.js), applied before the first paint by
// theme-boot.js; html is a document-level element, which a spec may name (TEST_STRATEGY.md §9).
staticTest.describe('the theme setting', () => {
  staticTest('dark chosen in the account wins over a light OS', async ({ on, page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await on(page).main.do.openProfile();

    await on(page).modal.profile.do.chooseTheme('dark');

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(on(page).map()).toHaveAttribute('data-tiles', 'dark');
    await on(page).a11y.check('dark chosen over a light OS, account open');
  });

  staticTest(
    'the choice is kept on this device, and system follows the OS again',
    async ({ on, page }) => {
      await page.emulateMedia({ colorScheme: 'light' });
      await page.goto('/');
      await on(page).main.do.openProfile();
      await on(page).modal.profile.do.chooseTheme('dark');
      await page.reload();

      await expect(on(page).map()).toHaveAttribute('data-tiles', 'dark');

      await on(page).main.do.openProfile();
      await on(page).modal.profile.do.chooseTheme('system');
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    },
  );

  staticTest('the choices are reached and switched by the arrow keys', async ({ on, page }) => {
    await page.goto('/');
    await on(page).main.do.openProfile();
    const theme = on(page).modal.profile.locators.theme;

    await theme.radio('system').focus();
    await page.keyboard.press('ArrowRight');

    await expect(theme.radio('light')).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });
});
