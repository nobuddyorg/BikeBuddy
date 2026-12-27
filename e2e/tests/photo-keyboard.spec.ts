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
      await expect(on(page).modal.lightbox.locators.buttons.close).toBeFocused();

      await page.keyboard.press('Escape');
      await expect(on(page).modal.lightbox()).toBeHidden();
      await expect(opener).toBeFocused();
    },
  );
}

staticTest('deleting photos keeps the focus among them', async ({ on, page }) => {
  const { deleteButtons, dropzone, openers } = on(page).detail.locators.photos;
  const deleteByKeyboard = async (index: number) => {
    await deleteButtons.nth(index).focus();
    await page.keyboard.press('Enter');
  };

  await deleteByKeyboard(1);
  await expect(openers).toHaveCount(2);
  await expect(openers.nth(1)).toBeFocused();
  await expect(openers.nth(1)).toHaveAccessibleName('Photo 2 of 2');

  await deleteByKeyboard(1);
  await expect(openers).toHaveCount(1);
  await expect(openers.nth(0)).toBeFocused();

  await deleteByKeyboard(0);
  await expect(openers).toHaveCount(0);
  await expect(dropzone).toBeFocused();
});

staticTest('taking a photo delete back focuses that photo', async ({ on, page }) => {
  const { deleteButtons, openers } = on(page).detail.locators.photos;
  await deleteButtons.nth(1).focus();
  await page.keyboard.press('Enter');
  await expect(openers).toHaveCount(2);

  await page.keyboard.press('Control+z');

  await expect(openers).toHaveCount(3);
  await expect(openers.nth(1)).toBeFocused();
});

staticTest('a photo deleted in the viewer comes back there', async ({ on, page }) => {
  const { lightbox } = on(page).modal;
  const { openers } = on(page).detail.locators.photos;
  await on(page).detail.do.openPhoto(1);
  await expect(lightbox.locators.counter).toHaveText('2 of 3');

  await lightbox.do.delete();
  await expect(lightbox.locators.counter).toHaveText('2 of 2');
  await on(page).main.do.undo();
  await expect(lightbox.locators.counter).toHaveText('2 of 3');
  // Not on the page behind it, which is out of reach.
  await expect(lightbox().locator(':focus')).toHaveCount(1);
  await lightbox.do.close();
  await expect(openers).toHaveCount(3);

  await openers.nth(1).press('Enter');
  await lightbox.do.delete();
  await page.keyboard.press('Escape');
  await expect(openers).toHaveCount(2);
  await expect(openers.nth(1)).toBeFocused();
});
