import { expect, fullstackTest } from './fullstack-test';
import { devUserTours } from './store';

const NAMES = ['Harz', 'Odenwald', 'Rhön', 'Spessart', 'Taunus'];

fullstackTest('tours deleted right before signing out stay deleted', async ({ on, page, seed }) => {
  for (const [index, name] of NAMES.entries()) {
    await seed.tour({ name, time: `2026-06-0${index + 1}T08:00:00Z` });
  }
  await page.goto('/');
  await on(page).list.do.enterSelectMode();
  // More than go out at a time.
  for (const name of NAMES.slice(0, 4)) await on(page).list.row(name).do.click();
  await on(page).list.do.deleteSelected();
  await expect(on(page).list.locators.count).toHaveText('1');

  await on(page).main.do.logout();

  await expect(on(page).main.locators.buttons.login).toBeVisible();
  // Read at once: signing out has waited for them, long before the Undo window ends.
  expect((await devUserTours()).map(({ name }) => name)).toEqual(['Taunus']);
  await on(page).main.locators.buttons.login.click();
  await expect(on(page).list.locators.names).toHaveText(['Taunus']);
});
