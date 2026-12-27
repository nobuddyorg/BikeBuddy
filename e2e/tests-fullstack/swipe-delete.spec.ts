import { expect, fullstackTest } from './fullstack-test';

fullstackTest.describe('swipe to delete a tour', () => {
  fullstackTest.use({ hasTouch: true });

  fullstackTest.beforeEach(async ({ seed }) => {
    await seed.tour({ name: 'Swipe Tour A', time: '2026-06-02T08:00:00Z' });
    await seed.tour({ name: 'Swipe Tour B', time: '2026-06-01T08:00:00Z' });
  });

  fullstackTest('swiping past the threshold deletes that tour only', async ({ on, page }) => {
    await page.goto('/');
    await expect(on(page).main.locators.userMenu).toBeVisible();
    await expect(on(page).list.locators.names).toHaveCount(2);

    await on(page).list.row('Swipe Tour A').do.swipeToDelete();

    await expect(on(page).list.locators.names).toHaveCount(1);
    await expect(on(page).list.locators.names.first()).toHaveText('Swipe Tour B');
  });

  fullstackTest('Undo keeps the tour', async ({ on, page }) => {
    await page.goto('/');
    await expect(on(page).main.locators.userMenu).toBeVisible();

    await on(page).list.row('Swipe Tour A').do.swipeToDelete();
    await expect(on(page).list.locators.names).toHaveCount(1);
    await on(page).main.do.undo();

    await expect(on(page).list.locators.names).toHaveCount(2);
  });

  fullstackTest(
    'a swipe short of the threshold snaps back with no action',
    async ({ on, page }) => {
      await page.goto('/');
      await expect(on(page).main.locators.userMenu).toBeVisible();

      // Under ui/rowGestures.js's 72 px threshold.
      await on(page).list.row('Swipe Tour A').do.swipe(30);

      await expect(on(page).list.locators.names).toHaveCount(2);
      // Not left stuck or half-transformed.
      await on(page).list.row('Swipe Tour A').do.click();
      await expect(on(page).detail.locators.name).toHaveText('Swipe Tour A');
    },
  );

  fullstackTest('swiping while in select mode is a no-op', async ({ on, page }) => {
    await page.goto('/');
    await expect(on(page).main.locators.userMenu).toBeVisible();

    await on(page).list.row('Swipe Tour A').do.longPress();
    await expect(on(page).list.locators.selection.bar).toBeVisible();

    await on(page).list.row('Swipe Tour A').do.swipe(120);

    await expect(on(page).modal.confirm()).toBeHidden();
    await expect(on(page).list.locators.names).toHaveCount(2);
    await expect(on(page).list.locators.selection.bar).toBeVisible();
  });
});
