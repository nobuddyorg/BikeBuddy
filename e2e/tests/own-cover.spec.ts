import type { Route } from '@playwright/test';
import { expect, json, mockCollection, mockPlan, staticTest } from '../fixtures/api-mocks';
import { english } from '../fixtures/collection-journeys';
import { lookBackAccount, RIDDEN_AND_PLANNED, RIDDEN_TRIP } from '../fixtures/look-back-journeys';
import { OWN_COVER_ID } from '../fixtures/collection-api';
import { WEEKEND } from '../fixtures/trips';

// A picture of the rider's own as the cover, which a trip or a collection can have before anything is ridden.

const PICTURE = 'fixtures/sample.jpg';
const TEXT_FILE = 'fixtures/collection-api.ts';
const PLAN = mockPlan({ id: 'plan-lake', name: 'To the lake' });
const SUMMER = mockCollection({ id: 'c-summer', name: 'Next summer', planIds: [PLAN.id] });

staticTest.use({ viewport: { width: 1280, height: 900 } });

staticTest.describe('before anything is ridden', () => {
  staticTest.use({
    mockAccount: { tours: [], plans: [PLAN], trips: [WEEKEND], collections: [SUMMER] },
  });

  staticTest('a trip gets a picture, and loses it again', async ({ collectionApi, on, page }) => {
    const { a11y, collections, main, modal, places, trip } = on(page);
    const { highlights } = modal.collection;
    const { own } = highlights;
    await page.goto('/');
    await places.do.showCollections();
    const card = collections.locators.cards.filter({ hasText: WEEKEND.name });
    await expect(card.locator('img')).toHaveCount(0);

    await collections.do.open(WEEKEND.name);
    await trip.do.openCoverPicker();
    await expect(own.locators.upload).toBeVisible();
    await expect(own.locators.remove).toBeHidden();
    await expect(highlights.locators.none).toBeHidden();
    await a11y.check('the choice of a cover without any photo');
    await own.do.upload(PICTURE);
    await expect(highlights()).toBeHidden();
    await expect(main.locators.toasts.last()).toContainText(english['memory.coverChosen']);
    expect(collectionApi.storedTrips()[0].ownCoverId).toBe(OWN_COVER_ID);
    await trip.do.close();
    await expect(card.locator('img')).toHaveCount(1);

    // A change of the trip leaves it, here and where it is read anew.
    await collections.do.open(WEEKEND.name);
    const saved = page.waitForResponse((response) => response.request().method() === 'PUT');
    await trip.do.archive();
    await saved;
    await page.reload();
    await collections.locators.archive.title.click();
    await expect(collections.locators.archive.cards.locator('img')).toHaveCount(1);

    await collections.locators.archive.cards.first().click();
    await trip.do.openCoverPicker();
    await expect(own.locators.picture).toHaveCount(1);
    await a11y.check('the choice of a cover with a picture of the rider’s own');
    await own.locators.remove.click();
    await expect(own.locators.status).toHaveText(english['memory.ownCoverRemoved']);
    await expect(own.locators.upload).toBeFocused();
    await expect(own.locators.picture).toHaveCount(0);
    expect(collectionApi.storedTrips()[0].ownCoverId).toBe('');
    await highlights.locators.close.click();
    await trip.do.close();
    await expect(collections.locators.archive.cards.locator('img')).toHaveCount(0);
  });

  staticTest(
    'a collection shows it in its list and above its planned routes',
    async ({ on, page }) => {
      const { collection, collections, lookBack, modal, places } = on(page);
      const {
        highlights,
        highlights: { own },
      } = modal.collection;
      await page.goto('/');
      await places.do.showCollections();
      await collections.do.open(SUMMER.name);
      await expect(lookBack.locators.buttons.slideShow).toBeHidden();

      await collection.locators.buttons.menu.click();
      await collection.locators.buttons.chooseCover.click();
      await own.do.upload(PICTURE);
      await expect(highlights()).toBeHidden();

      await expect(lookBack.locators.buttons.slideShow).toBeVisible();
      await lookBack.locators.buttons.slideShow.click();
      await expect(modal.lightbox()).toBeVisible();
      await modal.lightbox.do.close();
      await collection.do.close();
      await expect(
        collections.locators.cards.filter({ hasText: SUMMER.name }).locator('img'),
      ).toHaveCount(1);
    },
  );

  staticTest.describe('where it fails', () => {
    staticTest.use({ allowedConsoleErrors: { matching: [/status of 400/] } });

    staticTest('the dialog says why, and takes another one', async ({ on, page }) => {
      const { collections, modal, places, trip } = on(page);
      const {
        highlights,
        highlights: { own },
      } = modal.collection;
      await page.goto('/');
      await places.do.showCollections();
      await collections.do.open(WEEKEND.name);
      await trip.do.openCoverPicker();

      await own.do.upload(TEXT_FILE);
      await expect(own.locators.status).toHaveText(english['errors.imageType']);

      const cover = '**/api/v1/collections/*/cover';
      const refuse = (route: Route) =>
        json(route, { status: 400, body: { error: 'errors.storageLimit' } });
      await page.route(cover, refuse);
      await own.do.upload(PICTURE);
      await expect(own.locators.status).toHaveText(english['errors.storageLimit']);

      await page.unroute(cover, refuse);
      await own.do.upload(PICTURE);
      await expect(highlights()).toBeHidden();
    });
  });
});

staticTest.describe('with photos of rides', () => {
  staticTest.use({ mockAccount: lookBackAccount() });

  staticTest('a photo of a ride takes its place', async ({ collectionApi, on, page }) => {
    const { collection, collections, main, modal, places, trip } = on(page);
    const {
      highlights,
      highlights: { own },
    } = modal.collection;
    const { photos, marks } = highlights.locators;
    await page.goto('/');
    await places.do.showCollections();
    await collections.do.open(RIDDEN_TRIP.name);
    await trip.do.openCoverPicker();
    await own.do.upload(PICTURE);
    await expect(highlights()).toBeHidden();
    await trip.do.openCoverPicker();
    await expect(marks).toHaveCount(0);
    await photos.first().click();
    await expect(highlights()).toBeHidden();
    await expect.poll(() => collectionApi.storedTrips()[0].cover).toBeTruthy();
    expect(collectionApi.storedTrips()[0].ownCoverId).toBeFalsy();
    await trip.do.close();

    await collections.do.open(RIDDEN_AND_PLANNED.name);
    const openPicker = async () => {
      await collection.locators.buttons.menu.click();
      await collection.locators.buttons.chooseCover.click();
    };
    await openPicker();
    await own.do.upload(PICTURE);
    await expect(highlights()).toBeHidden();
    await openPicker();
    await expect(own.locators.picture).toHaveCount(1);
    await photos.first().click();
    await expect(highlights()).toBeHidden();
    await expect(main.locators.toasts.last()).toContainText(english['memory.coverChosen']);
    await openPicker();
    await expect(own.locators.picture).toHaveCount(0);
    await expect(marks).toHaveCount(1);
  });
});
