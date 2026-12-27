import type { Page } from '@playwright/test';
import { expect, json, mockCollection, mockPlan, PLANNED_ROUTE } from '../fixtures/api-mocks';
import { listItem, mapEntry, mockTour, type MockTour } from '../fixtures/api-responses';
import type { CollectionApi } from '../fixtures/collection-api';
import { storedNow } from '../fixtures/collection-journeys';
import type { On } from '../fixtures/planner-journeys';
import { acceptRide, RECORDING } from '../fixtures/ride-upload';
import { RIDE_A_DAY_LATER, RIDE_ELSEWHERE, RIDE_THAT_FITS } from '../fixtures/road-rides';
import { roadTest } from '../fixtures/road-test';
import { openPlan, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { WEEKEND } from '../fixtures/trips';

const PHONE = { width: 390, height: 844 };
const PLANNED_AND_RIDDEN = 'Planned 145 km, ridden 130 km';

roadTest.use({
  mockAccount: { tours: [RIDE_THAT_FITS, RIDE_A_DAY_LATER, RIDE_ELSEWHERE], trips: [WEEKEND] },
});

const ridesOfDay = (collectionApi: CollectionApi, number: number) =>
  storedTrip(collectionApi, WEEKEND).days[number - 1].tourIds ?? [];

/** The weekend with this ride on its second day. */
const riddenBy = ({ id }: MockTour) => ({
  ...WEEKEND,
  days: WEEKEND.days.map((day, index) => (index === 1 ? { ...day, tourIds: [id] } : day)),
});

const undo = (on: On, page: Page) =>
  on(page).main.locators.toasts.getByRole('button', { name: 'Undo' }).click();

roadTest(
  'a ride that fits is offered, and is in its day only once the rider says so',
  async ({ collectionApi, on, page }) => {
    await openPlan(page, { on, trip: WEEKEND });
    const { map, tripDay, tripRides: rides } = on(page);
    // Neither the one around Hamburg, nor the one with the wrong date while another fits.
    await expect(rides.locators.offers).toHaveCount(1);
    await expect(rides.offer(RIDE_THAT_FITS.name)).toContainText('fits day 2.');
    await expect(map()).toHaveAttribute('data-ridden-lines', '0');
    expect(ridesOfDay(collectionApi, 2)).toEqual([]);

    await rides.do.add(RIDE_THAT_FITS.name);
    await expect.poll(() => ridesOfDay(collectionApi, 2)).toEqual([RIDE_THAT_FITS.id]);
    await expect(rides()).toBeHidden();
    await expect(on(page).trip.locators.title).toBeFocused();
    await expect(tripDay(2).locators.head).toContainText(PLANNED_AND_RIDDEN);
    await expect(map()).toHaveAttribute('data-ridden-lines', '1');
    await expect(map()).toHaveAttribute('data-lines', '3');

    await undo(on, page);
    await expect(rides.offer(RIDE_THAT_FITS.name)).toBeVisible();
    await expect(tripDay(2).locators.head).not.toContainText('ridden');
    await expect.poll(() => ridesOfDay(collectionApi, 2)).toEqual([]);
  },
);

roadTest(
  'a ride with the wrong date is only a guess, and "Not now" ends the question',
  async ({ collectionApi, on, page }) => {
    await openPlan(page, { on, trip: WEEKEND });
    const { a11y, tripRides: rides } = on(page);
    await a11y.check('rides on offer');
    await rides.do.dismiss(RIDE_THAT_FITS.name);
    await expect(rides.offer(RIDE_A_DAY_LATER.name)).toContainText(
      'may belong to day 2. Its date is one day off.',
    );
    await rides.do.dismiss(RIDE_A_DAY_LATER.name);
    await expect(rides()).toBeHidden();
    expect(ridesOfDay(collectionApi, 2)).toEqual([]);
  },
);

roadTest.describe('two rides on one day', () => {
  const EVENING = mockTour({
    ...RIDE_A_DAY_LATER,
    name: 'Evening round',
    createdAt: '2090-06-03T16:00:00.000Z',
    distance: 22,
  });
  roadTest.use({
    viewport: PHONE,
    mockAccount: { tours: [RIDE_THAT_FITS, EVENING], trips: [WEEKEND] },
  });

  roadTest('go into it with one tap', async ({ collectionApi, on, page }) => {
    await openPlan(page, { on, trip: WEEKEND });
    const { tripDay, tripRides: rides } = on(page);
    await expect(rides.locators.addAll).toHaveText('Add all that fit (2)');
    await rides.locators.addAll.click();
    await expect.poll(() => ridesOfDay(collectionApi, 2)).toHaveLength(2);
    await expect(tripDay(2).locators.head).toContainText('Planned 145 km, ridden 152 km');
    // One step, taken back at once.
    await undo(on, page);
    await expect(rides.locators.offers).toHaveCount(2);
    await expect.poll(() => ridesOfDay(collectionApi, 2)).toEqual([]);
  });
});

roadTest.describe('a day with a ride', () => {
  roadTest.use({
    mockAccount: { tours: [RIDE_THAT_FITS, RIDE_ELSEWHERE], trips: [riddenBy(RIDE_THAT_FITS)] },
  });

  for (const { device, viewport, goBack } of [
    {
      device: 'a large screen',
      viewport: { width: 1280, height: 800 },
      goBack: (on: On, page: Page) => on(page).detail.do.close(),
    },
    { device: 'a phone', viewport: PHONE, goBack: (_on: On, page: Page) => page.goBack() },
  ]) {
    roadTest.describe(`on ${device}`, () => {
      roadTest.use({ viewport });

      roadTest('opens the ride and comes back to the trip', async ({ collectionApi, on, page }) => {
        await openPlan(page, { on, trip: WEEKEND });
        const { a11y, detail, map, tripRides: rides } = on(page);
        await a11y.check('a day with a ride');
        await rides.do.open(RIDE_THAT_FITS.name);
        await expect(detail()).toContainText(RIDE_THAT_FITS.name);
        await expect(map()).toHaveAttribute('data-lines', '0');
        await goBack(on, page);
        await expect(map()).toHaveAttribute('data-ridden-lines', '1');
        await expect(rides.ridden(RIDE_THAT_FITS.name).getByRole('button').first()).toBeFocused();

        await rides.do.takeOff(RIDE_THAT_FITS.name);
        await expect.poll(() => ridesOfDay(collectionApi, 2)).toEqual([]);
        await expect(rides.locators.ridden).toHaveCount(0);
        await undo(on, page);
        await expect(rides.ridden(RIDE_THAT_FITS.name)).toBeVisible();
        await expect.poll(() => ridesOfDay(collectionApi, 2)).toEqual([RIDE_THAT_FITS.id]);
      });
    });
  }

  roadTest('is clean once the ride is deleted', async ({ collectionApi, on, page }) => {
    await openPlan(page, { on, trip: WEEKEND });
    const { detail, main, map, tripDay, tripRides: rides } = on(page);
    await rides.do.open(RIDE_THAT_FITS.name);
    await detail.do.deleteTour();
    await expect(tripDay(2).locators.head).not.toContainText('ridden');
    await expect(map()).toHaveAttribute('data-ridden-lines', '0');
    await expect(map()).toHaveAttribute('data-lines', '3');
    // Until Undo has passed it could come back.
    expect(ridesOfDay(collectionApi, 2)).toEqual([RIDE_THAT_FITS.id]);
    await main.locators.toastCloseButtons.first().click();
    await expect.poll(() => ridesOfDay(collectionApi, 2)).toEqual([]);
  });
});

roadTest(
  'any ride can be chosen for a day that has come, even one that does not fit',
  async ({ collectionApi, on, page }) => {
    await openPlan(page, { on, trip: WEEKEND });
    const { a11y, tripDay, tripRides: rides } = on(page);
    await tripDay(3).do.openMenu();
    await expect(tripDay(3).entry('note')).toBeVisible();
    await expect(tripDay(3).entry('choose-ride')).toBeHidden();
    await expect(tripDay(3).entry('mark')).toBeHidden();
    await page.keyboard.press('Escape');

    await tripDay(1).do.choose('choose-ride');
    const { choice } = rides.locators;
    await expect(choice.rides).toHaveCount(3);
    await expect(choice.rides.last()).toContainText(RIDE_A_DAY_LATER.name);
    await a11y.check('rides to choose from');
    await choice.search.fill('nowhere');
    await expect(choice.none).toHaveText('Nothing for “nowhere”.');
    await choice.search.fill('harbour');
    await expect(choice.rides).toHaveText([new RegExp(RIDE_ELSEWHERE.name)]);
    await choice.rides.click();
    await expect(choice.root).toBeHidden();
    await expect.poll(() => ridesOfDay(collectionApi, 1)).toEqual([RIDE_ELSEWHERE.id]);
    await expect(tripDay(1).locators.head).toContainText('ridden 40 km');
  },
);

roadTest.describe('without a recording', () => {
  const FROM_PLAN = mockTour({
    ...RIDE_THAT_FITS,
    id: '00000009-0000-4000-9000-000000000000',
    name: 'Frankfurt – Hotel at the Gate',
    createdAt: '2090-06-02T12:00:00.000Z',
    distance: 144,
  });
  roadTest.use({
    mockAccount: { tours: [], trips: [WEEKEND] },
    allowedConsoleErrors: { matching: [/api\/v1\/tours/] },
  });

  roadTest('a day is marked as ridden from its plan', async ({ collectionApi, on, page }) => {
    const uploads = await acceptRide(page, { ride: FROM_PLAN });
    await openPlan(page, { on, trip: WEEKEND });
    const { trip, tripDay } = on(page);
    await tripDay(1).do.choose('mark');
    await expect(trip.locators.choice.root).toContainText('It is no recording');
    await trip.do.choose('Mark as ridden');
    await expect.poll(() => ridesOfDay(collectionApi, 1)).toEqual([FROM_PLAN.id]);
    await expect(tripDay(1).locators.head).toContainText('Planned 144 km, ridden 144 km');
    expect(uploads).toHaveLength(1);
    expect(uploads[0]).toContain('<time>2090-06-02T12:00:00Z</time>');
    expect(uploads[0]).toContain('Taken from the plan of the trip, not recorded.');
    // It has its ride now.
    await tripDay(1).do.openMenu();
    await expect(tripDay(1).entry('mark')).toBeHidden();
  });

  roadTest('a day cannot be marked without a network, and says so', async ({ on, page }) => {
    await openPlan(page, { on, trip: WEEKEND });
    await page.evaluate(`(async () => {
      const { offline } = await import('/ui/offlineState.js');
      offline.set(new Date());
    })()`);
    const { tripDay } = on(page);
    await tripDay(1).do.openMenu();
    for (const entry of ['mark', 'choose-ride'] as const) {
      await expect(tripDay(1).entry(entry)).toHaveAttribute('aria-disabled', 'true');
      await expect(tripDay(1).entry(entry)).toHaveAccessibleDescription('This needs a network.');
    }
  });

  roadTest('and says why where that fails', async ({ collectionApi, on, page }) => {
    await page.route('**/api/v1/tours', (route) =>
      route.request().method() === 'POST'
        ? json(route, { status: 409, body: { error: 'errors.storageLimit' } })
        : json(route, { body: [] }),
    );
    await openPlan(page, { on, trip: WEEKEND });
    await on(page).tripDay(1).do.choose('mark');
    await on(page).trip.do.choose('Mark as ridden');
    await expect(on(page).main.locators.alerts).toContainText('The ride could not be created.');
    expect(ridesOfDay(collectionApi, 1)).toEqual([]);
  });
});

roadTest.describe('after an upload', () => {
  const PLAN = mockPlan({
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Through the Vosges',
    route: { ...PLANNED_ROUTE, points: RIDE_THAT_FITS.heatmapData },
  });
  const WISHES = mockCollection({
    id: 'e5555555-5555-4555-8555-555555555555',
    name: 'Wishes',
    planIds: [PLAN.id],
  });
  roadTest.use({
    mockAccount: { tours: [], trips: [WEEKEND], plans: [PLAN], collections: [WISHES] },
  });

  for (const { place, arrive } of [
    { place: 'the list', arrive: (_on: On, page: Page) => page.goto('/') },
    {
      place: 'its open trip',
      arrive: (on: On, page: Page) => openTrip(page, { on, trip: WEEKEND }),
    },
  ]) {
    roadTest(
      `the ride is one tap away from its day, from ${place}`,
      async ({ collectionApi, on, page }) => {
        await acceptRide(page, { ride: RIDE_THAT_FITS });
        await arrive(on, page);
        const { main, modal, tripDay } = on(page);
        await main.do.openUpload();
        await modal.upload.do.pickFile(RECORDING);
        await modal.upload.do.submit();
        const offer = main.locators.toasts.filter({ hasText: WEEKEND.name });
        // First the question that waits: the offer goes after a while.
        await expect(modal.ridden.question()).toContainText(WISHES.name);
        await expect(offer).toHaveCount(0);
        await modal.ridden.question.do.yes();
        await expect(offer).toContainText(`“${RIDE_THAT_FITS.name}” fits day 2.`);
        expect(ridesOfDay(collectionApi, 2)).toEqual([]);
        await offer.getByRole('button', { name: 'Add to day 2' }).click();
        await expect.poll(() => ridesOfDay(collectionApi, 2)).toEqual([RIDE_THAT_FITS.id]);
        await expect(tripDay(2).locators.head).toContainText(PLANNED_AND_RIDDEN);
        expect(storedNow(collectionApi, WISHES.id)?.tourIds).toEqual([RIDE_THAT_FITS.id]);
      },
    );
  }

  roadTest('several rides lead to the trip, which offers them', async ({ on, page }) => {
    const recorded = [
      RIDE_THAT_FITS,
      mockTour({ ...RIDE_THAT_FITS, id: RIDE_ELSEWHERE.id, name: 'Afternoon' }),
    ];
    const stored: MockTour[] = [];
    await page.route('**/api/v1/tours', (route) => {
      if (route.request().method() !== 'POST') return json(route, { body: stored.map(listItem) });
      stored.push(recorded[stored.length]);
      return json(route, { status: 201, body: listItem(stored[stored.length - 1]) });
    });
    await page.route('**/api/v1/map', (route) => json(route, { body: stored.map(mapEntry) }));
    await page.goto('/');
    const { main, modal, tripRides: rides } = on(page);
    await main.do.openUpload();
    await modal.upload.do.pickFiles([RECORDING, { ...RECORDING, name: 'afternoon.gpx' }]);
    await modal.upload.do.submit();
    // Two went that way, and one of them can be the plan.
    await expect(modal.ridden.question()).toContainText(PLAN.name);
    await page.keyboard.press('Escape');
    const offer = main.locators.toasts.filter({ hasText: `Several of your rides fit` });
    await offer.getByRole('button', { name: 'Open trip' }).click();
    await expect(rides.locators.offers).toHaveCount(2);
  });
});
