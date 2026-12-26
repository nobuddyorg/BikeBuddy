import type { Locator } from '@playwright/test';
import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { boxOf } from '../geometry';

// The main actions and the way out of each dialog are thumb-sized, upright and held sideways.

const MIN_TARGET_PX = 44;
// Layout rounds to fractions of a pixel.
const ROUNDING_PX = 0.5;

const HEATMAP: [number, number][] = [
  [48.1, 11.5],
  [48.2, 11.6],
];

/** The controls smaller than a target, by their text or accessible name. */
async function tooSmall(controls: Locator[]) {
  const measured = await Promise.all(
    controls.map(async (control) => {
      const { width, height } = await boxOf(control);
      return { control: await control.ariaSnapshot(), side: Math.min(width, height) };
    }),
  );
  return measured.filter(({ side }) => side < MIN_TARGET_PX - ROUNDING_PX);
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  staticTest.describe(`a phone of ${viewport.width}×${viewport.height}`, () => {
    staticTest.use({ viewport, hasTouch: true, isMobile: true });

    staticTest.describe('with a tour', () => {
      staticTest.use({
        mockAccount: {
          tours: [
            mockTour({
              id: '11111111-1111-4111-8111-111111111111',
              name: 'Alpine Loop',
              heatmapData: HEATMAP,
            }),
          ],
        },
      });

      staticTest('the header and the dialogs', async ({ on, page }) => {
        await page.goto('/');
        const { main, modal } = on(page);
        const { upload, profile } = modal;
        await expect(main.locators.buttons.upload).toBeVisible();
        expect(await tooSmall([main.locators.buttons.upload])).toEqual([]);

        await main.do.openUpload();
        const uploadButtons = upload.locators.buttons;
        expect(await tooSmall([uploadButtons.submit, uploadButtons.close])).toEqual([]);
        await upload.do.close();

        await main.do.openProfile();
        const { logout, exportData, saveName, close } = profile.locators.buttons;
        expect(await tooSmall([logout, exportData, saveName, close])).toEqual([]);

        await profile.do.openDeleteAccount();
        const deletion = profile.locators.deleteAccountModal;
        expect(await tooSmall([deletion.confirm, deletion.close])).toEqual([]);
      });

      staticTest('an open tour and the question before it is deleted', async ({ on, page }) => {
        await page.goto('/');
        const { detail, list, modal } = on(page);
        await list.row('Alpine Loop').do.tap();
        const { edit, downloadGpx, delete: deleteTour } = detail.locators.buttons;
        await expect(edit).toBeVisible();
        expect(await tooSmall([edit, downloadGpx, deleteTour])).toEqual([]);

        await deleteTour.click();
        const { ok, cancel, close } = modal.confirm.locators.buttons;
        expect(await tooSmall([ok, cancel, close])).toEqual([]);
      });
    });

    staticTest('signing in', async ({ on, page }) => {
      await page.goto('/');
      await on(page).main.do.logout();
      const { login, promptLogin } = on(page).main.locators.buttons;
      await expect(promptLogin).toBeVisible();
      expect(await tooSmall([login, promptLogin])).toEqual([]);
    });
  });
}
