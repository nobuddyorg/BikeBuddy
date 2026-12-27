import type { Locator } from '@playwright/test';
import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { accountWith, openTrip } from '../fixtures/trip-journeys';
import { WEEKEND } from '../fixtures/trips';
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

    staticTest.describe('with two tours', () => {
      staticTest.use({
        mockAccount: {
          tours: [
            mockTour({
              id: '11111111-1111-4111-8111-111111111111',
              name: 'Alpine Loop',
              heatmapData: HEATMAP,
            }),
            mockTour({ id: '22222222-2222-4222-8222-222222222222', name: 'Coastal Run' }),
          ],
        },
      });

      staticTest('the bar and the dialogs', async ({ on, page }) => {
        await page.goto('/');
        const { main, modal, places } = on(page);
        const { upload, profile } = modal;
        await expect(places.locators.buttons.add).toBeVisible();
        expect(await tooSmall(await places().getByRole('button').all())).toEqual([]);

        await main.do.openUpload();
        const uploadButtons = upload.locators.buttons;
        expect(await tooSmall([uploadButtons.submit, uploadButtons.close])).toEqual([]);
        await upload.do.close();

        await main.do.openProfile();
        await profile.do.setName('Another name');
        await expect(profile.locators.buttons.saveName).toBeVisible();
        expect(await tooSmall(await profile().getByRole('button').all())).toEqual([]);

        await profile.do.openDeleteAccount();
        const deletion = profile.locators.deleteAccountModal;
        expect(await tooSmall([deletion.confirm, deletion.close])).toEqual([]);
      });

      staticTest(
        'an open tour and the question before several are deleted',
        async ({ on, page }) => {
          await page.goto('/');
          const { detail, list, modal } = on(page);
          await list.row('Alpine Loop').do.tap();
          const { close, edit, downloadGpx, delete: deleteTour, menu } = detail.locators.buttons;
          await expect(menu).toBeVisible();
          expect(await tooSmall([close, menu, detail.locators.photos.add])).toEqual([]);
          await detail.do.openMenu();
          await expect(edit).toBeVisible();
          expect(await tooSmall([edit, downloadGpx, deleteTour])).toEqual([]);

          await page.goBack();
          await page.goBack();
          await list.do.enterSelectMode();
          await list.locators.rows.first().click();
          await list.locators.rows.last().click();
          await list.locators.buttons.deleteSelected.click();
          const { ok, cancel } = modal.confirm.locators.buttons;
          expect(await tooSmall([ok, cancel])).toEqual([]);
        },
      );
    });

    staticTest.describe('with a trip', () => {
      staticTest.use({ mockAccount: accountWith(WEEKEND) });

      staticTest('what unfolds in the dialogs of a trip', async ({ on, page }) => {
        await openTrip(page, { on, trip: WEEKEND });
        const { stay, tripLists } = on(page);
        await tripLists.do.open('costs');
        await expect(tripLists.locators.costs.settings).toBeVisible();
        expect(await tooSmall([tripLists.locators.costs.settings])).toEqual([]);
        await tripLists.do.close('costs');
        await stay.do.open(1);
        await expect(stay.locators.more).toBeVisible();
        expect(await tooSmall([stay.locators.more])).toEqual([]);
      });
    });

    staticTest('signing in', async ({ on, page }) => {
      await page.goto('/');
      await on(page).main.do.logout();
      const { login } = on(page).main.locators.buttons;
      await expect(login).toBeVisible();
      expect(await tooSmall([login])).toEqual([]);
    });
  });
}
