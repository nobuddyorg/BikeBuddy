import { expectNoAxeViolations } from '../axe';
import { expect, staticTest } from '../fixtures/api-mocks';
import { boxOf, takesEveryTap } from '../geometry';

// The account is a page of its own on a phone, and a dialog where there is room beside it.

for (const { screen, viewport } of [
  { screen: 'a phone', viewport: { width: 390, height: 844 } },
  { screen: 'a small phone', viewport: { width: 320, height: 568 } },
  { screen: 'a phone held sideways', viewport: { width: 844, height: 390 } },
]) {
  staticTest.describe(`on ${screen}`, () => {
    staticTest.use({ viewport });

    staticTest('the account fills the screen, and its way out stays', async ({ on, page }) => {
      const { main, modal } = on(page);
      const { buttons, card } = modal.profile.locators;
      await page.goto('/');
      await main.do.openProfile();

      expect(await boxOf(card)).toEqual({ x: 0, y: 0, ...viewport });
      await buttons.deleteAccount.scrollIntoViewIfNeeded();
      await expect(buttons.deleteAccount).toBeInViewport({ ratio: 1 });
      await expect(buttons.close).toBeInViewport({ ratio: 1 });
      await expectNoAxeViolations(page, `the account on ${screen}`);
      await buttons.close.click();

      await expect(modal.profile()).toBeHidden();
      await expect(main.locators.buttons.profile).toBeFocused();
    });
  });
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 720, height: 450 },
]) {
  staticTest.describe(`the help from the account at ${viewport.width}×${viewport.height}`, () => {
    staticTest.use({ viewport });

    staticTest('lies above it, and Back returns to it', async ({ on, page }) => {
      const { main, modal } = on(page);
      await page.goto('/');
      await main.do.openHelp();

      await expect.poll(() => takesEveryTap(modal.help.locators.buttons.close)).toBe(true);
      await page.goBack();

      await expect(modal.help()).toBeHidden();
      expect(await takesEveryTap(modal.profile.locators.buttons.close)).toBe(true);
    });
  });
}

staticTest('on a desktop the account stays a dialog', async ({ on, page }) => {
  await page.goto('/');
  await on(page).main.do.openProfile();

  const box = await boxOf(on(page).modal.profile.locators.card);
  expect(box.width).toBe(440);
  expect(box.y).toBeGreaterThan(0);
});
