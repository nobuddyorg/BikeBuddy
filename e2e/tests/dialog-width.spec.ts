import type { Locator } from '@playwright/test';
import { expect, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import { account, openAlps } from '../fixtures/collection-journeys';
import { boxOf } from '../geometry';

// Every dialog has one capped width and keeps 16px to the viewport edge (#773). On a phone it takes
// the whole width, and what is in it keeps the 16px.

const DIALOG_MAX_WIDTH_PX = 440;
const EDGE_MARGIN_PX = 16;
const PLAN = mockPlan({ id: '33333333-3333-4333-8333-333333333333', name: 'Swabian Alb' });
const LONG_NAME = 'Very long ride name '.repeat(10).trim();

staticTest.use({
  mockAccount: {
    tours: [
      mockTour({ id: '11111111-1111-4111-8111-111111111111', name: LONG_NAME }),
      mockTour({ id: '22222222-2222-4222-8222-222222222222', name: 'Coastal Run' }),
    ],
  },
});

async function expectWithinCap(card: Locator, content: Locator) {
  const box = await boxOf(card);
  const inside = await boxOf(content);
  expect(box.width).toBeLessThanOrEqual(DIALOG_MAX_WIDTH_PX);
  expect(box.x).toBeGreaterThanOrEqual(EDGE_MARGIN_PX - 0.5);
  expect(inside.x - box.x).toBeGreaterThanOrEqual(EDGE_MARGIN_PX - 0.5);
}

async function expectFullWidth(card: Locator, content: Locator) {
  const box = await boxOf(card);
  const inside = await boxOf(content);
  const { width } = content.page().viewportSize()!;
  expect([box.x, box.width]).toEqual([0, width]);
  expect(inside.x).toBeCloseTo(EDGE_MARGIN_PX, 0);
  expect(inside.x + inside.width).toBeLessThanOrEqual(width - EDGE_MARGIN_PX + 0.5);
}

for (const { expectWidth, ...viewport } of [
  { width: 1440, height: 900, expectWidth: expectWithinCap },
  { width: 320, height: 640, expectWidth: expectFullWidth },
]) {
  staticTest.describe(`at ${viewport.width} px`, () => {
    staticTest.use({ viewport });

    staticTest(
      'the delete confirmation keeps its width with a 200-character name',
      async ({ on, page }) => {
        await page.goto('/');
        const { buttons, rows } = on(page).list.locators;
        await on(page).list.do.enterSelectMode();
        await rows.first().click();
        await rows.last().click();
        await buttons.deleteSelected.click();

        await expect(on(page).modal.confirm.locators.message).toContainText(LONG_NAME);
        const { card, message } = on(page).modal.confirm.locators;
        await expectWidth(card, message);
      },
    );

    staticTest('the account deletion dialog keeps its width', async ({ on, page }) => {
      await page.goto('/');
      await on(page).main.do.openProfile();
      await on(page).modal.profile.do.openDeleteAccount();

      await expect(on(page).modal.profile.locators.deleteAccountModal.root).toBeVisible();
      const { card, warning } = on(page).modal.profile.locators.deleteAccountModal;
      await expectWidth(card, warning);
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

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  staticTest.describe(`the choice of tours at ${viewport.width} px`, () => {
    staticTest.use({ mockAccount: { ...account(), plans: [PLAN] }, viewport });

    staticTest('leaves its room to the list, not to its tabs', async ({ on, page }) => {
      await openAlps(page, on);
      await on(page).collection.locators.buttons.add.click();
      const { planned, ridden, search } = on(page).modal.collection.items.locators;
      await expect(planned).toBeVisible();

      const [left, right, field] = [await boxOf(planned), await boxOf(ridden), await boxOf(search)];
      expect([left.height, right.height]).toEqual([field.height, field.height]);
      expect(left.width).toBeCloseTo(right.width, 0);
      expect(right.x + right.width - left.x).toBeGreaterThan(field.width - 4);
    });
  });
}
