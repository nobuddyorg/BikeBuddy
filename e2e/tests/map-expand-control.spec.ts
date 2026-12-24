import type { Locator } from '@playwright/test';
import { expect, mockTour, staticTest } from '../fixtures/api-mocks';

// The expanded map's button says what it does next, in name and icon (#777).

staticTest.use({
  mockAccount: {
    tours: [
      mockTour({
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Alpine Loop',
        heatmapData: [
          [48.1, 11.5],
          [48.2, 11.6],
        ],
      }),
    ],
  },
});

const iconOf = (button: Locator) => button.locator('use').getAttribute('href');

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: { width: 390, height: 844 } });

  staticTest('the full-screen map is left through a "Close map" control', async ({ on, page }) => {
    await page.goto('/');
    await on(page).main.do.openMobileMap();
    const control = on(page).main.locators.buttons.mapExpand;
    await expect(control).toHaveAccessibleName('Close map');
    await expect(control).not.toHaveAttribute('aria-pressed');
    expect(await iconOf(control)).toBe('icons.svg#collapse');

    await control.click();

    await expect(on(page).list.row('Alpine Loop').locators.content).toBeVisible();
    await expect(on(page).main.locators.buttons.mobileMapFab).toBeVisible();
    // Off-screen with the map now, so only its attribute can be read.
    await expect(control).toHaveAttribute('aria-label', 'Expand map');
  });

  staticTest('Back on the enlarged map of a tour returns to the tour', async ({ on, page }) => {
    await page.goto('/');
    await on(page).list.row('Alpine Loop').do.click();
    await on(page).main.locators.buttons.mapExpand.click();
    await expect(on(page).detail()).toBeHidden();

    await page.goBack();

    await expect(on(page).detail()).toBeVisible();
    await expect(on(page).main.locators.buttons.mapExpand).toHaveAccessibleName('Expand map');
    await page.goBack();
    await expect(on(page).detail()).toBeHidden();
    await expect(on(page).main.locators.buttons.mobileMapFab).toBeVisible();
  });

  staticTest('closed through its control, it leaves no Back step behind', async ({ on, page }) => {
    await page.goto('/');
    await on(page).main.do.openMobileMap();
    await on(page).main.locators.buttons.mapExpand.click();
    await expect(on(page).main.locators.buttons.mobileMapFab).toBeVisible();

    await page.goBack();

    await expect(page).toHaveURL('about:blank');
  });
});

staticTest('on a desktop the expanded map offers to restore the panels', async ({ on, page }) => {
  await page.goto('/');
  const control = on(page).main.locators.buttons.mapExpand;
  await expect(control).toHaveAccessibleName('Expand map');
  expect(await iconOf(control)).toBe('icons.svg#expand');

  await on(page).main.do.toggleSidebar();

  await expect(control).toHaveAccessibleName('Restore panels');
  expect(await iconOf(control)).toBe('icons.svg#collapse');
});
