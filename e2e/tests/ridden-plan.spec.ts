import type { Page } from '@playwright/test';
import { expect, mockCollection, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import { ALPS, message, RHINE, saveElsewhere, storedNow } from '../fixtures/collection-journeys';
import type { On } from '../fixtures/planner-journeys';
import { acceptRides, RECORDING } from '../fixtures/ride-upload';

const lineAt = (latitude: number) =>
  Array.from({ length: 41 }, (_, index): [number, number] => [latitude, 10 + index / 40]);
const routeAt = (latitude: number) => ({
  points: lineAt(latitude),
  distanceKm: 75,
  durationSeconds: 5400,
  motorwayKm: 0,
  withinMotorwayLimit: true,
});

const STELVIO = mockPlan({
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Stelvio Pass',
  route: routeAt(46.5),
});
const GLOCKNER = mockPlan({
  id: '44444444-4444-4444-8444-444444444444',
  name: 'Grossglockner',
  route: routeAt(47.1),
});
const MORNING = mockTour({
  id: '88888888-8888-4888-8888-888888888888',
  name: 'Morning ride',
  createdAt: '2026-07-01T08:00:00.000Z',
  distance: 76,
  heatmapData: lineAt(46.5),
});
const NEXT_DAY = mockTour({
  id: '99999999-9999-4999-8999-999999999999',
  name: 'Next day',
  createdAt: '2026-07-02T08:00:00.000Z',
  distance: 77,
  heatmapData: lineAt(47.1),
});
const PASSES = mockCollection({
  id: ALPS.id,
  name: 'Passes',
  tourIds: [RHINE.id],
  planIds: [STELVIO.id, GLOCKNER.id],
  order: 'own',
  itemOrder: [STELVIO.id, RHINE.id, GLOCKNER.id],
});
const SUMMER = mockCollection({
  id: 'f6666666-6666-4666-8666-666666666666',
  name: 'Summer',
  planIds: [STELVIO.id],
});

staticTest.use({
  allowedConsoleErrors: { matching: [/status of 409 .*\/api\/v1\/collections\//] },
  // New for each test: what is uploaded goes into it.
  mockAccount: async ({}, use) => {
    await use({ tours: [RHINE], plans: [STELVIO, GLOCKNER], collections: [PASSES, SUMMER] });
  },
});

async function upload(page: Page, on: On, files: (typeof RECORDING)[]) {
  await page.goto('/');
  const { main, modal } = on(page);
  await main.do.openUpload();
  await modal.upload.do.pickFiles(files);
  await modal.upload.do.submit();
  await expect(modal.ridden.question()).toBeVisible();
}

staticTest(
  'a ride takes the place of the plan it follows in each collection, until Undo',
  async ({ collectionApi, mockAccount, on, page }) => {
    await acceptRides(page, { rides: [MORNING], tours: mockAccount.tours });
    await upload(page, on, [RECORDING]);
    const { a11y, list, main, modal, places } = on(page);
    const { question } = modal.ridden;
    await expect(question()).toHaveAccessibleName(
      message('ridden.question', { name: STELVIO.name }),
    );
    await expect(question()).toHaveAccessibleDescription(/Passes Summer$/);
    await expect(question()).toContainText(MORNING.name);
    await a11y.check('the question whether a ride was the plan');
    await question.do.yes();
    await expect
      .poll(() => storedNow(collectionApi))
      .toMatchObject({
        planIds: [GLOCKNER.id],
        itemOrder: [MORNING.id, RHINE.id, GLOCKNER.id],
      });
    await expect
      .poll(() => storedNow(collectionApi, SUMMER.id))
      .toMatchObject({ planIds: [], tourIds: [MORNING.id] });
    await places.do.showTours();
    await expect(list.locators.rows).toHaveCount(2);

    await main.do.undo();
    await expect
      .poll(() => storedNow(collectionApi))
      .toMatchObject({ tourIds: [RHINE.id], itemOrder: PASSES.itemOrder });
    await expect
      .poll(() => storedNow(collectionApi, SUMMER.id))
      .toMatchObject({ planIds: [STELVIO.id], tourIds: [] });
  },
);

staticTest(
  'several rides are one question, and what is unticked can still be chosen by hand',
  async ({ collectionApi, mockAccount, on, page }) => {
    await acceptRides(page, { rides: [MORNING, NEXT_DAY], tours: mockAccount.tours });
    await upload(page, on, [RECORDING, { ...RECORDING, name: 'next-day.gpx' }]);
    const { a11y, collection, collections, main, modal } = on(page);
    const { choice, question } = modal.ridden;
    await expect(question.locators.routes).toHaveCount(2);
    await a11y.check('the question about several rides');
    await question.route(GLOCKNER.name).uncheck();
    // Meanwhile, on another device.
    saveElsewhere(collectionApi, { name: 'High passes' });
    await question.do.yes();
    await expect(main.locators.toasts.last()).toContainText(
      message('ridden.done', { name: STELVIO.name }),
    );
    await expect
      .poll(() => storedNow(collectionApi))
      .toMatchObject({ name: 'High passes', itemOrder: [MORNING.id, RHINE.id, GLOCKNER.id] });

    await collections.do.open('High passes');
    await expect(collection.locators.tours.first()).toBeVisible();
    await collection.do.openTourMenu(GLOCKNER.name);
    await collection.locators.tourMenu.ridden.click();
    // "No" is remembered: it is one ride among the others, the newest first.
    await expect(choice.locators.fitting).toHaveCount(0);
    await expect(choice.locators.others).toHaveText([/Next day/, /Morning ride/, /the Rhine/]);
    await a11y.check('the choice of a ride for a planned route');
    await choice.locators.search.fill('rhine');
    await expect(choice.locators.others).toHaveText([/the Rhine/]);
    await choice.locators.search.fill('next');
    await choice.ride(NEXT_DAY.name).click();
    await expect(collection.tour(NEXT_DAY.name)).toBeFocused();
    await expect
      .poll(() => storedNow(collectionApi))
      .toMatchObject({ planIds: [], itemOrder: [MORNING.id, RHINE.id, NEXT_DAY.id] });
  },
);

staticTest.describe('a full collection', () => {
  const RIDES = Array.from({ length: 199 }, (_, index) =>
    mockTour({
      id: `70000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      name: `Ride ${index}`,
    }),
  );
  const TOURS = [...RIDES, MORNING];
  staticTest.use({
    mockAccount: {
      tours: TOURS,
      plans: [STELVIO],
      collections: [{ ...PASSES, tourIds: RIDES.map(({ id }) => id), planIds: [STELVIO.id] }],
    },
  });

  staticTest(
    'has room for the ride of its last plan, and offers it first',
    async ({ collectionApi, on, page }) => {
      await page.goto('/');
      const { collection, collections, main, modal } = on(page);
      await collections.do.open(PASSES.name);
      await expect(collection.locators.tours.first()).toBeVisible();
      await collection.do.openTourMenu(STELVIO.name);
      await collection.locators.tourMenu.ridden.click();
      await expect(modal.ridden.choice.locators.fitting).toHaveText([/Morning ride/]);
      await modal.ridden.choice.locators.fitting.click();
      await expect
        .poll(() => storedNow(collectionApi))
        .toMatchObject({ planIds: [], tourIds: { length: 200 } });

      await main.do.undo();
      await expect
        .poll(() => storedNow(collectionApi))
        .toMatchObject({ planIds: [STELVIO.id], tourIds: { length: 199 } });
    },
  );
});
