import { expect, mockCollection, mockPhoto, staticTest } from '../fixtures/api-mocks';
import {
  ALPS,
  RHINE,
  VOSGES,
  account,
  english,
  openAlps,
  refuseSaves,
  storedNow,
} from '../fixtures/collection-journeys';
import { boxOf } from '../geometry';

// The best photos of a collection: stars, "Not this one", the cover, and photos that are gone.

const RHINE_1 = { tourId: RHINE.id, imageId: 'rhine-1' };
const VOSGES_2 = { tourId: VOSGES.id, imageId: 'vosges-2' };

staticTest.describe('photos of a collection', () => {
  staticTest.use({ mockAccount: account() });

  staticTest('get a star, and lose it again', async ({ on, page, collectionApi }) => {
    await openAlps(page, on);
    const { stars, photos } = on(page).collection.locators;
    await expect(photos).toHaveCount(4);
    await expect(photos.first()).toHaveAccessibleName('Photo 1, Along the Rhine');
    await expect(stars.first()).toHaveAttribute('aria-pressed', 'false');
    // Once the photos are there nothing keeps the phone busy.
    await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);

    await stars.first().click();
    await expect(stars.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(stars.first()).toBeFocused();
    await expect.poll(() => storedNow(collectionApi)?.highlights).toEqual([RHINE_1]);

    await stars.first().click();
    await expect.poll(() => storedNow(collectionApi)?.highlights).toEqual([]);
  });

  staticTest('are looked at without a way to delete them', async ({ on, page, collectionApi }) => {
    await openAlps(page, on);
    const { collection, modal } = on(page);
    const { lightbox } = modal;
    const { star, useAsCover, dismiss } = lightbox.locators.buttons;
    await collection.locators.photos.first().click();
    await expect(lightbox()).toBeVisible();
    await expect(lightbox.locators.buttons.close).toBeFocused();
    await expect(lightbox.locators.buttons.delete).toBeHidden();

    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await lightbox.locators.buttons.next.click();
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    const shownNow = await lightbox.locators.counter.textContent();
    await useAsCover.click();
    await expect(useAsCover).toHaveText(english['memory.cover']);
    await expect(lightbox.locators.counter).toHaveText(shownNow ?? '');
    await expect.poll(() => storedNow(collectionApi)?.cover).toBeTruthy();
    await expect(dismiss).toBeVisible();
    await lightbox.do.close();
    await expect(collection()).toBeVisible();
  });

  for (const { locale, width } of [
    { locale: 'de-DE', width: 360 },
    { locale: 'fr-FR', width: 320 },
  ]) {
    staticTest.describe(`on a phone ${width} px wide, in ${locale}`, () => {
      staticTest.use({ locale, viewport: { width, height: 780 }, hasTouch: true });

      staticTest(
        'have what is offered in one row, below a centred number',
        async ({ on, page }) => {
          await openAlps(page, on);
          const { a11y, collection, modal } = on(page);
          const { buttons, counter } = modal.lightbox.locators;
          // The first one is the cover already, whose words are shorter.
          await collection.locators.photos.nth(1).click();
          const boxes = await Promise.all(
            [buttons.star, buttons.useAsCover, buttons.dismiss].map(boxOf),
          );
          for (const { y, width: buttonWidth } of boxes) {
            expect(y).toBeCloseTo(boxes[0].y, 0);
            expect(buttonWidth).toBeCloseTo(boxes[0].width, 0);
          }
          const number = await boxOf(counter);
          expect(number.x + number.width / 2).toBeCloseTo(width / 2, 0);
          await a11y.check('a photo of a collection');
        },
      );
    });
  }

  staticTest('stay out once dismissed, until Undo', async ({ on, page, collectionApi }) => {
    await openAlps(page, on);
    const { collection, main, modal } = on(page);
    const { photos } = collection.locators;
    await photos.first().click();
    await modal.lightbox.locators.buttons.dismiss.click();
    await expect(modal.lightbox.locators.counter).toHaveText(/of 3|3/);
    await modal.lightbox.do.close();
    await expect(photos).toHaveCount(3);
    await expect.poll(() => storedNow(collectionApi)?.dismissedImages).toEqual(['rhine-1']);

    await main.do.undo();
    await expect(photos).toHaveCount(4);
    await expect.poll(() => storedNow(collectionApi)?.dismissedImages).toEqual([]);
  });

  staticTest('stand beside each other where there is room', async ({ on, page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await openAlps(page, on);
    const { collection, modal } = on(page);
    const { photos } = modal.collection.highlights.locators;
    await collection.locators.buttons.chooseHighlights.click();
    await expect(photos).toHaveCount(4);
    const [first, last] = [await boxOf(photos.first()), await boxOf(photos.last())];
    expect(last.y).toBeCloseTo(first.y, 0);
    expect(last.x).toBeGreaterThan(960);
  });

  staticTest('are all in one dialog, tour by tour', async ({ on, page, collectionApi }) => {
    await openAlps(page, on);
    const { collection, modal } = on(page);
    const { highlights } = modal.collection;
    await collection.locators.buttons.chooseHighlights.click();
    await expect(highlights.locators.photos).toHaveCount(4);
    // Only a chosen photo has a star.
    await expect(highlights.locators.marks).toHaveCount(0);
    await highlights.locators.photos.last().click();
    await expect(highlights.locators.photos.last()).toHaveAttribute('aria-pressed', 'true');
    await expect(highlights.locators.marks).toHaveCount(1);
    await highlights.locators.close.click();

    await expect(collection.locators.buttons.chooseHighlights).toBeFocused();
    await expect(collection.locators.stars.last()).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => storedNow(collectionApi)?.highlights).toEqual([VOSGES_2]);
  });

  staticTest('lend one to the cover, from the menu', async ({ on, page, collectionApi }) => {
    await openAlps(page, on);
    const { collection, main, modal } = on(page);
    const { highlights } = modal.collection;
    await collection.locators.buttons.menu.click();
    await collection.locators.buttons.chooseCover.click();
    await expect(highlights.locators.photos).toHaveCount(4);
    // What the card shows while none is chosen.
    await expect(highlights.locators.photos.first()).toHaveAttribute('aria-pressed', 'true');

    await highlights.locators.photos.last().click();

    await expect(highlights()).toBeHidden();
    await expect(main.locators.toasts.last()).toContainText(english['memory.coverChosen']);
    await expect.poll(() => storedNow(collectionApi)?.cover).toEqual(VOSGES_2);
    expect(storedNow(collectionApi)?.highlights).toEqual([]);
  });

  staticTest('open from the map in the same way', async ({ on, page }) => {
    await openAlps(page, on);
    const { map, modal } = on(page);
    await map.do.showPins();
    await expect(map.locators.pins.markers).toHaveCount(1);
    await map.locators.pins.markers.click();
    await expect(modal.lightbox.locators.buttons.star).toBeVisible();
    await expect(modal.lightbox.locators.buttons.delete).toBeHidden();
  });

  staticTest.describe('while saving fails', () => {
    staticTest.use({ allowedConsoleErrors: { matching: [/status of 500/] } });

    staticTest('keep their star, and the dialog says so', async ({ on, page, collectionApi }) => {
      await openAlps(page, on);
      const { collection, modal } = on(page);
      const { highlights } = modal.collection;
      const accept = await refuseSaves(page, { status: 500, error: 'errors.unexpected' });
      await collection.locators.buttons.chooseHighlights.click();
      await highlights.locators.photos.first().click();
      await expect(highlights.locators.status).toHaveText(english['collection.notSaved']);
      await accept();
      await expect(highlights.locators.status).toHaveText('');
      expect(storedNow(collectionApi)?.highlights).toEqual([RHINE_1]);
    });
  });
});

staticTest.describe('photos that two collections share', () => {
  const best = mockCollection({
    id: 'f6666666-6666-4666-8666-666666666666',
    name: 'Best of',
    tourIds: [RHINE.id, VOSGES.id],
  });
  staticTest.use({ mockAccount: { ...account(), collections: [ALPS, best] } });

  staticTest('get their star in the open one', async ({ on, page, collectionApi }) => {
    const { collection, collections } = on(page);
    await openAlps(page, on);
    await expect(collection.locators.stars).toHaveCount(4);
    await collection.do.close();
    await collections.row(best.name).click();
    await expect(collection.locators.tours).toHaveCount(2);

    await collection.locators.stars.first().click();

    await expect(collection.locators.stars.first()).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => storedNow(collectionApi, best.id)?.highlights).toEqual([RHINE_1]);
    expect(storedNow(collectionApi)?.highlights).toEqual([]);
  });
});

staticTest.describe('photos that are gone', () => {
  const gone = {
    ...RHINE,
    images: [
      { ...mockPhoto({ id: 'rhine-1' }), url: '/gone.jpg', thumbUrl: '/gone-small.jpg' },
      mockPhoto({ id: 'rhine-2' }),
    ],
  };
  staticTest.use({
    mockAccount: {
      tours: [gone],
      collections: [{ ...ALPS, tourIds: [RHINE.id], highlights: [RHINE_1], texts: [] }],
    },
    allowedConsoleErrors: { matching: [/status of 404/] },
  });

  staticTest('leave the colours of their tour', async ({ on, page }) => {
    await page.goto('/');
    const { collection, collections } = on(page);
    await collections.do.open(ALPS.name);
    const { photos, title } = collection.locators;
    await expect(photos).toHaveCount(2);
    await expect(photos.first().locator('img')).toHaveCount(0);
    await expect(title).toHaveText(ALPS.name);
  });
});

staticTest.describe('tours without photos', () => {
  staticTest.use({
    mockAccount: {
      tours: account().tours.map((tour) => ({ ...tour, images: [] })),
      collections: [ALPS],
    },
  });

  staticTest('show no highlights at all', async ({ on, page }) => {
    await openAlps(page, on);
    await expect(on(page).collection.locators.highlights).toHaveCount(0);
    await expect(on(page).collection.locators.buttons.chooseHighlights).toBeHidden();
  });
});
