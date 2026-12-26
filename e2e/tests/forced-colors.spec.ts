import type { Locator } from '@playwright/test';
import { expect, mockPlan, staticTest } from '../fixtures/api-mocks';
import { luminancesAcross } from '../pixels';

// Windows high contrast replaces every border and background colour, so focus needs an outline.

const across = (control: Locator) => luminancesAcross(control, { margin: 5 });

/** The largest change of luminance between two pictures of one control: 1 is black for white. */
const largestChange = (before: number[], after: number[]) =>
  Math.max(...before.map((luminance, index) => Math.abs(luminance - after[index])));

staticTest('a focused field and drop area look focused', async ({ on, page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/');
  await on(page).main.do.openUpload();
  const { name, description, dropzone } = on(page).modal.upload.locators;
  await name.focus();
  const idleDescription = await across(description);
  const idleDropzone = await across(dropzone);

  await page.keyboard.press('Tab');
  await expect(description).toBeFocused();
  expect(largestChange(idleDescription, await across(description))).toBeGreaterThan(0.5);

  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(dropzone).toBeFocused();
  expect(largestChange(idleDropzone, await across(dropzone))).toBeGreaterThan(0.5);
});

staticTest.describe('beside a saved plan', () => {
  const plan = mockPlan({ id: '33333333-3333-4333-8333-333333333333', name: 'Swabian Alb' });
  staticTest.use({ mockAccount: { tours: [], plans: [plan] } });

  staticTest('what scrolls beneath its figures does not show through', async ({ on, page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/');
    await on(page).plans.do.open(plan.name);
    const { outcome, result } = on(page).planner.locators;
    await expect(result.root).toBeVisible();
    await expect(outcome).toHaveCSS('background-color', /^rgb\(/);
  });
});
