import { expect, mockPhoto, mockTour, staticTest } from '../fixtures/api-mocks';

// Every thumbnail is a named button that opens the lightbox from the keyboard (#772).

const PHOTOS = [1, 2, 3].map((index) =>
  mockPhoto({ id: `33333333-3333-4333-8333-00000000000${index}` }),
);

staticTest.use({
  mockAccount: {
    tours: [
      mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Alpine Loop', images: PHOTOS }),
    ],
  },
});

staticTest.beforeEach(async ({ on, page }) => {
  await page.goto('/');
  await on(page).list.row('Alpine Loop').do.click();
  await expect(on(page).detail.locators.photos.openers).toHaveCount(PHOTOS.length);
});

staticTest(
  'thumbnails have distinct names and sit before their delete buttons',
  async ({ on, page }) => {
    const { openers } = on(page).detail.locators.photos;
    await expect(openers.nth(0)).toHaveAccessibleName('Photo 1 of 3');
    await expect(openers.nth(2)).toHaveAccessibleName('Photo 3 of 3');

    await openers.nth(0).focus();
    await page.keyboard.press('Tab');
    await expect(on(page).detail.locators.photos.deleteButtons.nth(0)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(openers.nth(1)).toBeFocused();
    await on(page).a11y.check('tour detail with photo buttons');
  },
);

for (const key of ['Enter', ' ']) {
  staticTest(
    `"${key}" on a thumbnail opens that photo, and closing returns focus`,
    async ({ on, page }) => {
      const opener = on(page).detail.locators.photos.openers.nth(1);
      await opener.focus();
      await page.keyboard.press(key);

      await expect(on(page).modal.lightbox()).toBeVisible();
      await expect(on(page).modal.lightbox.locators.counter).toHaveText('2 of 3');

      await page.keyboard.press('Escape');
      await expect(on(page).modal.lightbox()).toBeHidden();
      await expect(opener).toBeFocused();
    },
  );
}
