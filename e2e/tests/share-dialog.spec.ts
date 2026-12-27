import type { Page } from '@playwright/test';
import { expect, mockPhoto, mockTour, staticTest } from '../fixtures/api-mocks';
import { boxOf } from '../geometry';

// The dialog around the picture to share: on small screens, by keyboard, and handing the file over.

const LONG_NAME = 'From Frankfurt over the hills and far away and home again '.repeat(3).trim();
const PHOTOS = Array.from({ length: 12 }, (_, index) => ({
  ...mockPhoto({ id: `photo-${index}` }),
  url: `http://127.0.0.1:10000/devstoreaccount1/tour-images/${index}.jpg`,
}));

staticTest.use({
  mockAccount: {
    tours: [
      mockTour({
        id: '11111111-1111-4111-8111-111111111111',
        name: LONG_NAME,
        distance: 160,
        elevationGain: 1200,
        movingSeconds: 12_345,
        heatmapData: Array.from({ length: 101 }, (_, index) => [48 + index / 100, 8]),
        images: PHOTOS,
      }),
    ],
  },
});

/** A browser that shares files, and keeps what it was asked to share. */
const shareFiles = (page: Page) =>
  page.addInitScript(() => {
    navigator.canShare = ({ files }: ShareData = {}) => Boolean(files?.length);
    navigator.share = ({ files }: ShareData = {}) => {
      document.body.dataset.shared = files?.map(({ name, type }) => `${name} ${type}`).join();
      return Promise.reject(new DOMException('closed', 'AbortError'));
    };
  });

staticTest.beforeEach(async ({ page }) => {
  await page.route('**/devstoreaccount1/tour-images/*', (route) =>
    route.fulfill({
      path: 'fixtures/sample.jpg',
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
});

for (const screen of [
  { width: 390, height: 844, colorScheme: 'light' as const },
  { width: 320, height: 640, colorScheme: 'dark' as const },
]) {
  staticTest.describe(`on a phone ${screen.width} pixels wide`, () => {
    const { colorScheme, ...viewport } = screen;
    staticTest.use({ viewport, colorScheme });

    staticTest('everything fits, and the picture stays in view', async ({ on, page }) => {
      const { share } = on(page).modal;
      await page.goto('/');
      await on(page).list.row(LONG_NAME).do.click();
      await share.do.openForTour();
      await expect(share.locators.preview).toHaveAccessibleName(/Distance/);
      await on(page).a11y.check('picture to share with home hidden');

      const preview = await boxOf(share.locators.preview);
      expect(preview.height).toBeLessThan(viewport.height / 2);
      const { submit, close } = share.locators.buttons;
      for (const control of [submit, close, share.format('story'), share.locators.photos.first()]) {
        const { width, height } = await boxOf(control);
        expect(Math.min(width, height)).toBeGreaterThanOrEqual(43.5);
      }

      await share.do.showHome();
      await submit.scrollIntoViewIfNeeded();
      await expect(share.locators.figures).toHaveCount(4);
      await expect(share.locators.preview).toBeInViewport({ ratio: 1 });
      await expect(submit).toBeInViewport({ ratio: 1 });
      const overflow = await share().evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth);
      expect(overflow).toBe(0);
      await on(page).a11y.check('picture to share with home shown');
    });
  });
}

staticTest(
  'the whole dialog fits a desktop, with every format in one place',
  async ({ on, page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { share } = on(page).modal;
    await page.goto('/');
    await on(page).list.row(LONG_NAME).do.click();
    await share.do.openForTour();
    await expect(share.locators.preview).toHaveAccessibleName(/Distance/);
    await expect(share.locators.buttons.submit).toBeInViewport({ ratio: 1 });
    await on(page).a11y.check('picture to share on a desktop');

    const before = await boxOf(share.format('story'));
    await share.do.chooseFormat('square');
    await expect.poll(() => share.picture.size()).toEqual({ width: 1080, height: 1080 });
    expect(await boxOf(share.format('story'))).toEqual(before);
  },
);

staticTest('the keyboard chooses, closes and comes back', async ({ on, page }) => {
  const { share } = on(page).modal;
  await page.goto('/');
  await on(page).list.row(LONG_NAME).do.click();
  const { menu } = on(page).detail.locators.buttons;
  await menu.press('Enter');
  await share.locators.buttons.openForTour.press('Enter');

  await expect(share.format('story')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(share.format('post')).toBeChecked();
  await page.keyboard.press('Tab');
  await expect(share.locators.photos.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(share.locators.photos.first()).toBeChecked();
  await expect.poll(() => share.picture.size()).toEqual({ width: 1080, height: 1350 });

  await page.keyboard.press('Escape');
  await expect(share()).toBeHidden();
  await expect(menu).toBeFocused();

  // Everything is as at first again.
  await page.keyboard.press('Enter');
  await share.locators.buttons.openForTour.press('Enter');
  await expect(share.format('story')).toBeChecked();
  await expect(share.locators.photos.nth(1)).toBeChecked();
  await expect(share.locators.hideHome).toBeChecked();
  await share.do.close();
  await expect(share()).toBeHidden();
});

staticTest('a browser that shares files gets the picture', async ({ on, page }) => {
  await shareFiles(page);
  const { share } = on(page).modal;
  await page.goto('/');
  await on(page).list.row(LONG_NAME).do.click();
  await share.do.openForTour();
  await expect(share.locators.buttons.submit).toHaveText('Share');

  await share.do.submit();

  await expect(on(page).main()).toHaveAttribute(
    'data-shared',
    /^From_Frankfurt_.*\.png image\/png$/,
  );
  // The list of apps was closed again, which is no error.
  await expect(share.locators.error).toBeHidden();
  await expect(share()).toBeVisible();
});

staticTest('a photo that takes its time is announced', async ({ on, page }) => {
  const { share } = on(page).modal;
  let answer = () => {};
  const asked = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/tour-images/1.jpg', async (route) => {
    await asked;
    await route.fallback();
  });
  await page.goto('/');
  await on(page).list.row(LONG_NAME).do.click();
  await share.do.openForTour();
  await expect(share.locators.preview).toHaveAccessibleName(/Distance/);

  await share.do.choosePhoto(2);
  await expect(share.locators.status).toHaveText('Preparing the picture…');
  // Another choice meanwhile wins over the photo that comes later.
  await share.do.choosePhoto(0);
  await expect(share.locators.status).toHaveText('');
  answer();
  await expect.poll(() => share.picture.drawnAround({ x: 540, y: 60 }, 20)).toBe(0);
});
