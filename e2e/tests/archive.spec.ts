import { expect, mockCollection, staticTest } from '../fixtures/api-mocks';
import { english, message } from '../fixtures/collection-journeys';
import { lookBackAccount, RIDDEN_AND_PLANNED, RIDDEN_TRIP } from '../fixtures/look-back-journeys';
import { WEEKEND } from '../fixtures/trips';

// Trips and collections on one page: one kind alone, the archive below them, the cover of a trip, and the
// rides that the list of tours leaves to their trips.

const TRIP = RIDDEN_TRIP.name;
const COLLECTION = RIDDEN_AND_PLANNED.name;

staticTest.use({ mockAccount: lookBackAccount(), viewport: { width: 1280, height: 900 } });

staticTest('one kind is shown alone where there are both', async ({ on, page }) => {
  const { a11y, collections, places } = on(page);
  const { cards, filter, heading } = collections.locators;
  await page.goto('/');
  await places.do.showCollections();
  await expect(cards).toHaveCount(2);
  await expect(filter.all).toHaveAttribute('aria-pressed', 'true');
  await expect(cards.filter({ hasText: TRIP })).toContainText(english['collections.trip']);
  await a11y.check('trips and collections with the choice between them');

  await filter.trips.click();
  await expect(cards).toHaveText([new RegExp(TRIP)]);
  await expect(filter.trips).toHaveAttribute('aria-pressed', 'true');
  await expect(filter.trips).toBeFocused();
  await expect(cards.first()).not.toContainText(english['collections.trip']);

  await filter.collections.click();
  await expect(cards).toHaveText([new RegExp(COLLECTION)]);

  // A visit begins with all of them, and without the other kind there is nothing to choose.
  await page.reload();
  await expect(cards).toHaveCount(2);
  await collections.do.open(COLLECTION);
  await on(page).collection.do.delete();
  await expect(filter.root).toBeHidden();
  await expect(heading).toHaveText(/^\s*Collections\s*1\s*$/);
  await expect(cards).toHaveCount(1);
});

staticTest('what is archived lies below the cards, for any device', async ({ on, page }) => {
  const { a11y, collection, collections, list, main, places, search, trip } = on(page);
  const { archive, cards } = collections.locators;
  await page.goto('/');
  await places.do.showCollections();
  await expect(cards).toHaveCount(2);
  await expect(archive.root).toBeHidden();

  await collections.do.open(TRIP);
  await trip.do.archive();
  await expect(trip()).toBeHidden();
  await expect(archive.title).toHaveText(message('archive.heading', { count: 1 }));
  await expect(archive.title).toBeFocused();
  await main.do.undo();
  await expect(archive.root).toBeHidden();
  await expect(cards.filter({ hasText: TRIP })).toBeFocused();

  await collections.do.open(TRIP);
  const saved = page.waitForResponse((response) => response.request().method() === 'PUT');
  await trip.do.archive();
  await saved;
  await collections.do.open(COLLECTION);
  const savedToo = page.waitForResponse((response) => response.request().method() === 'PUT');
  await collection.do.archive();
  await savedToo;
  await expect(archive.title).toHaveText(message('archive.heading', { count: 2 }));
  await expect(cards.filter({ visible: true })).toHaveCount(0);

  // Another device reads the same, and nothing about the rides has changed.
  await page.reload();
  await expect(archive.title).toHaveText(message('archive.heading', { count: 2 }));
  await archive.title.click();
  await expect(archive.cards).toHaveCount(2);
  await a11y.check('the open archive');
  await collections.locators.filter.trips.click();
  await expect(archive.cards).toHaveText([new RegExp(TRIP)]);
  await expect(archive.title).toHaveText(message('archive.heading', { count: 1 }));

  await archive.cards.first().click();
  await trip.do.takeOutOfArchive();
  await expect(main.locators.toasts.last()).toContainText(english['archive.undone']);
  await trip.do.close();
  await expect(archive.root).toBeHidden();
  await expect(cards.filter({ hasText: TRIP })).toBeVisible();

  await places.do.showTours();
  await list.do.search('all of it');
  await expect(search.locators.hits).toHaveText([new RegExp(COLLECTION)]);
});

staticTest(
  'a trip shows a photo of its rides, and another one if the rider wants',
  async ({ collectionApi, on, page }) => {
    const { a11y, collections, main, modal, places, trip } = on(page);
    await page.goto('/');
    await places.do.showCollections();
    const card = collections.locators.cards.filter({ hasText: TRIP });
    await expect(card.locator('img')).toHaveCount(1);

    await collections.do.open(TRIP);
    await trip.do.openCoverPicker();
    const { photos, marks } = modal.collection.highlights.locators;
    await expect(photos).toHaveCount(6);
    await expect(marks).toHaveCount(0);
    await a11y.check('the photos of a trip to choose from');
    await photos.last().click();
    await expect(modal.collection.highlights()).toBeHidden();
    await expect(main.locators.toasts.last()).toContainText(english['memory.coverChosen']);
    await expect
      .poll(() => collectionApi.storedTrips()[0].cover)
      .toEqual({ tourId: RIDDEN_TRIP.days[1].tourIds?.[0], imageId: 'photo-wine-31' });

    // No change of the trip itself, so there is nothing to take back.
    await expect(trip.locators.buttons.undo).toBeHidden();
    await page.reload();
    await trip.do.openCoverPicker();
    await expect(marks).toHaveCount(1);
  },
);

staticTest.describe('a trip nobody has ridden yet', () => {
  staticTest.use({
    mockAccount: {
      ...lookBackAccount(),
      trips: [WEEKEND],
      collections: [mockCollection({ id: RIDDEN_AND_PLANNED.id, name: COLLECTION })],
    },
  });

  staticTest('has no cover to choose, and all rides are listed', async ({ on, page }) => {
    const { collections, list, places, trip } = on(page);
    await page.goto('/');
    await expect(list.locators.count).toHaveText('2');
    await expect(list.locators.ofTrips).toBeHidden();
    await places.do.showCollections();
    await collections.do.open(WEEKEND.name);
    await trip.locators.buttons.menu.click();
    await expect(trip.locators.buttons.archive).toBeVisible();
    await expect(trip.locators.buttons.chooseCover).toBeHidden();
  });
});

staticTest('the rides of a trip are not in the list, which says so', async ({ on, page }) => {
  const { a11y, collections, list } = on(page);
  await page.goto('/');
  await expect(list.locators.ofTrips).toHaveText(message('tours.ofTrips.other', { count: 2 }));
  await expect(list.locators.count).toHaveText('0');
  await expect(list.locators.rows).toHaveCount(0);
  await a11y.check('the list of tours that leaves some to their trips');

  await list.locators.ofTrips.click();
  await expect(collections()).toBeVisible();
  await expect(collections.locators.filter.trips).toHaveAttribute('aria-pressed', 'true');
  await expect(collections.locators.cards).toHaveText([new RegExp(TRIP)]);
});
