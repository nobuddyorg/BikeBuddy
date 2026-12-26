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

  staticTest('the map is a place, which Back leaves for the tours', async ({ on, page }) => {
    await page.goto('/');
    const { map, tours } = on(page).places.locators.buttons;
    await on(page).places.do.showMap();
    await expect(on(page).map()).toBeVisible();
    await expect(on(page).list()).toBeHidden();
    await expect(map).toHaveAttribute('aria-current', 'page');
    await expect(map).toBeFocused();
    // It cannot be larger.
    await expect(on(page).main.locators.buttons.mapExpand).toBeHidden();

    await page.goBack();

    await expect(on(page).list.row('Alpine Loop').locators.content).toBeVisible();
    await expect(tours).toHaveAttribute('aria-current', 'page');
    await expect(on(page).map()).toBeHidden();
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
    await expect(on(page).places.locators.buttons.map).toBeVisible();
  });

  staticTest('left through the bar, it leaves no Back step behind', async ({ on, page }) => {
    await page.goto('/');
    await on(page).places.do.showMap();
    await on(page).places.do.showTours();

    await page.goBack();

    await expect(page).toHaveURL('about:blank');
  });

  staticTest('Escape on the enlarged map of a tour returns to the tour', async ({ on, page }) => {
    await page.goto('/');
    await on(page).list.row('Alpine Loop').do.click();
    const { mapExpand } = on(page).main.locators.buttons;
    await mapExpand.focus();
    await page.keyboard.press('Enter');
    await expect(mapExpand).toBeFocused();

    await page.keyboard.press('Escape');

    await expect(on(page).detail()).toBeVisible();
    await expect(mapExpand).toBeFocused();
  });

  staticTest('Escape closes a dialog on the map, which stays', async ({ on, page }) => {
    await page.goto('/');
    await on(page).places.do.showMap();
    await on(page).main.do.openProfile();

    await page.keyboard.press('Escape');

    await expect(on(page).modal.profile()).toBeHidden();
    await expect(on(page).map()).toBeVisible();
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

  await page.keyboard.press('Escape');
  await expect(control).toHaveAccessibleName('Restore panels');
});
