import type { Locator } from '@playwright/test';
import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { boxOf } from '../geometry';

// Every dialog has one capped width and keeps 16px to the viewport edge (#773), but for the account
// on a phone (account-on-a-phone.spec.ts).

const DIALOG_MAX_WIDTH_PX = 440;
const EDGE_MARGIN_PX = 16;
const LONG_NAME = 'Very long ride name '.repeat(10).trim();

staticTest.use({
  mockAccount: {
    tours: [mockTour({ id: '11111111-1111-4111-8111-111111111111', name: LONG_NAME })],
  },
});

async function expectWithinCap(card: Locator, viewportWidth: number) {
  const box = await boxOf(card);
  expect(box.width).toBeLessThanOrEqual(DIALOG_MAX_WIDTH_PX);
  expect(box.x).toBeGreaterThanOrEqual(EDGE_MARGIN_PX - 0.5);
  expect(box.x + box.width).toBeLessThanOrEqual(viewportWidth - EDGE_MARGIN_PX + 0.5);
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 320, height: 640 },
]) {
  staticTest.describe(`at ${viewport.width} px`, () => {
    staticTest.use({ viewport });

    staticTest(
      'the delete confirmation keeps its width with a 200-character name',
      async ({ on, page }) => {
        await page.goto('/');
        await on(page).list.row(LONG_NAME).do.click();
        await on(page).detail.locators.buttons.delete.click();

        await expect(on(page).modal.confirm.locators.message).toContainText(LONG_NAME);
        await expectWithinCap(on(page).modal.confirm.locators.card, viewport.width);
      },
    );

    staticTest('the account deletion dialog keeps its width', async ({ on, page }) => {
      await page.goto('/');
      await on(page).main.do.openProfile();
      await on(page).modal.profile.do.openDeleteAccount();

      await expect(on(page).modal.profile.locators.deleteAccountModal.root).toBeVisible();
      await expectWithinCap(
        on(page).modal.profile.locators.deleteAccountModal.card,
        viewport.width,
      );
    });

    staticTest(
      'the account deletion dialog keeps its button off the field',
      async ({ on, page }) => {
        await page.goto('/');
        await on(page).main.do.openProfile();
        await on(page).modal.profile.do.openDeleteAccount();

        const { warning, label, input, confirm } =
          on(page).modal.profile.locators.deleteAccountModal;
        const [warningBox, labelBox] = [await boxOf(warning), await boxOf(label)];
        const [inputBox, confirmBox] = [await boxOf(input), await boxOf(confirm)];
        expect(labelBox.y - (warningBox.y + warningBox.height)).toBeGreaterThanOrEqual(12);
        expect(confirmBox.y - (inputBox.y + inputBox.height)).toBeGreaterThanOrEqual(12);
      },
    );
  });
}
