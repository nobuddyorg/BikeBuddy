import { expect, staticTest } from '../fixtures/api-mocks';
import {
  ALPS,
  FOREST,
  RHINE,
  VOSGES,
  account,
  message,
  openAlps,
} from '../fixtures/collection-journeys';

// A picture to share of a collection and of one tour in it, with the lines and the photos on the screen.

const PHOTO_URLS = 'http://127.0.0.1:10000/devstoreaccount1/tour-images/**';
const PAST_DOUBLE_TAP_MS = 1000;

const photosOf = (tour: typeof RHINE) =>
  tour.images.map((photo) => ({
    ...photo,
    url: `http://127.0.0.1:10000/devstoreaccount1/tour-images/${photo.id}.jpg`,
  }));

staticTest.use({
  mockAccount: {
    ...account(),
    tours: account().tours.map((tour) => ({ ...tour, images: photosOf(tour) })),
  },
});

staticTest.beforeEach(async ({ page }) => {
  await page.route(PHOTO_URLS, (route) =>
    route.fulfill({
      path: 'fixtures/sample.jpg',
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
});

staticTest('a collection has all its lines on its picture', async ({ on, page }) => {
  await openAlps(page, on);
  const { collection, a11y, modal } = on(page);
  const { share } = modal;
  const { takeAlong } = on(page).lookBack.locators;

  await collection.do.sharePicture();

  // Two kilometres round either end of each line are hidden.
  await expect(share.locators.preview).toHaveAccessibleName(
    /^Preview, Vosges and back, 1\s*–\s*3 Jun 2026, Tours 3, Distance (9\d|10\d) km$/,
  );
  await expect(share.locators.error).toBeHidden();
  // "No photo", then those of both tours that have some.
  await expect(share.locators.photos).toHaveCount(5);
  await expect(share.locators.photos.nth(1)).toBeChecked();
  expect(await share.picture.drawnAround({ x: 540, y: 60 }, 20)).toBeGreaterThan(1000);
  // The first one's line, west to east.
  const { left, right } = await share.picture.lineBox();
  expect(right - left).toBeGreaterThan(100);
  await a11y.check('the picture of a collection');

  await share.do.showHome();
  await expect(share.locators.preview).toHaveAccessibleName(
    /Distance 240 km, Elevation gain 2,000 m/,
  );

  const download = page.waitForEvent('download');
  await share.do.submit();
  expect((await download).suggestedFilename()).toBe('Vosges_and_back.png');
  await share.do.close();
  await expect(takeAlong.picture).toBeFocused();
  await takeAlong.close.click();
  await expect(collection.locators.buttons.share).toBeFocused();
});

staticTest('from its line on the map, a tour has a picture of its own', async ({ on, page }) => {
  await openAlps(page, on);
  const { collection, map, modal } = on(page);
  const { tourMenu } = collection.locators;
  await map.do.settle();
  await map.do.clickLine('north');
  await expect(collection.tour(RHINE.name)).toHaveAttribute('aria-pressed', 'true');
  // Later than a double click, which would zoom.
  await page.clock.install();
  await page.clock.runFor(PAST_DOUBLE_TAP_MS);
  await map.do.clickLine('north');
  await page.clock.runFor(PAST_DOUBLE_TAP_MS);

  await tourMenu.share.click();

  await expect(modal.share.locators.preview).toHaveAccessibleName(
    /^Preview, Along the Rhine, 1 Jun 2026, Distance 3\d km$/,
  );
  await expect(modal.share.locators.photos).toHaveCount(3);
  await modal.share.do.close();
  await expect(collection.tour(RHINE.name)).toBeFocused();
  await expect(map()).toHaveAttribute('data-selected-line', RHINE.id);
});

staticTest('a tour opened from a collection can be shared as well', async ({ on, page }) => {
  await openAlps(page, on);
  const { collection, detail, modal } = on(page);
  await collection.do.openTourMenu(VOSGES.name);
  await collection.locators.tourMenu.open.click();
  await expect(detail.locators.name).toHaveText(VOSGES.name);

  await modal.share.do.openForTour();

  await expect(modal.share.locators.preview).toHaveAccessibleName(/^Preview, Vosges crest, /);
  await expect(modal.share.locators.photos).toHaveCount(3);
});

staticTest('without a tour there is nothing to share', async ({ on, page }) => {
  await openAlps(page, on);
  const { collection } = on(page);
  const { buttons, empty, tourMenu } = collection.locators;
  await expect(buttons.share).toBeVisible();

  for (const { name } of [RHINE, VOSGES, FOREST]) {
    await collection.do.openTourMenu(name);
    await tourMenu.remove.click();
  }

  await expect(empty).toBeVisible();
  await expect(buttons.share).toBeHidden();
  await expect(collection.locators.title).toHaveText(ALPS.name);
  await expect(on(page).main.locators.toasts.last()).toContainText(
    message('collection.removed', { name: ALPS.name }),
  );
});
