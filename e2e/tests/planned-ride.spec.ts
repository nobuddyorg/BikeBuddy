import type { Page } from '@playwright/test';
import {
  expect,
  json,
  mockCollection,
  mockPlan,
  mockTour,
  PLANNED_ROUTE,
  staticTest,
} from '../fixtures/api-mocks';
import { FAILED } from '../fixtures/api-responses';
import { RECORDING, acceptRide } from '../fixtures/ride-upload';
import type { CollectionApi } from '../fixtures/collection-api';
import { messagesIn, type On } from '../fixtures/planner-journeys';

// After the ride a plan becomes a tour: from its recording, or from the plan itself.

const english = messagesIn('en');

const PLAN = mockPlan({ id: '33333333-3333-4333-8333-333333333333', name: 'Swabian Alb' });
const RIDE = mockTour({
  id: '11111111-1111-4111-8111-111111111111',
  name: PLAN.name,
  heatmapData: PLANNED_ROUTE.points,
});

async function openPlan(page: Page, on: On) {
  await page.goto('/');
  await on(page).plans.do.open(PLAN.name);
}

async function expectRideInPlaceOfPlan(page: Page, on: On) {
  await expect(on(page).planner()).toBeHidden();
  await expect(on(page).detail.locators.name).toHaveText(PLAN.name);
  await expect(on(page).list.row(PLAN.name)()).toBeVisible();
  await expect(on(page).tabs.locators.done).toHaveAttribute('aria-selected', 'true');
  await expect(on(page).plans.locators.rows).toHaveCount(0);
}

const WISHES = mockCollection({
  id: 'e5555555-5555-4555-8555-555555555555',
  name: 'Wishes',
  planIds: [PLAN.id],
});
/** What the only collection holds: the ride, once it is stored, in the place of the plan. */
const rideOf = (collectionApi: CollectionApi) =>
  collectionApi.stored().map(({ tourIds, planIds }) => ({ tourIds, planIds }));

staticTest.use({ mockAccount: { tours: [], plans: [PLAN], collections: [WISHES] } });

staticTest(
  'a plan marked as ridden becomes a tour with its route',
  async ({ collectionApi, on, page, planApi }) => {
    const uploads = await acceptRide(page, { ride: RIDE });
    await openPlan(page, on);

    await on(page).planner.do.markAsRidden();

    await expectRideInPlaceOfPlan(page, on);
    await expect(on(page).main.locators.toasts).toHaveText(english['toast.planDone']);
    expect(planApi.stored()).toEqual([]);
    expect(uploads).toHaveLength(1);
    expect(uploads[0]).toContain(PLAN.name);
    expect(rideOf(collectionApi)).toEqual([{ tourIds: [RIDE.id], planIds: [] }]);

    // The planner took its Back step with it: one step back closes the tour.
    await page.goBack();
    await expect(on(page).detail()).toBeHidden();
    await expect(on(page).planner()).toBeHidden();
  },
);

staticTest('a slip onto the ridden button changes nothing', async ({ on, page, planApi }) => {
  const uploads = await acceptRide(page, { ride: RIDE });
  const { confirm } = on(page).modal;
  await openPlan(page, on);

  await on(page).planner.do.askToMarkAsRidden();
  await expect(confirm.locators.message).toContainText(PLAN.name);
  await on(page).a11y.check('question before a plan becomes a ride');
  await confirm.do.dismiss();

  await expect(confirm()).toBeHidden();
  await expect(on(page).planner.locators.buttons.markAsRidden).toBeFocused();
  await expect(on(page).planner.locators.stops).toHaveCount(2);
  expect(uploads).toEqual([]);
  expect(planApi.stored()).toEqual([PLAN]);
});

staticTest(
  'the recording of the ride takes the place of its plan',
  async ({ collectionApi, on, page, planApi }) => {
    const uploads = await acceptRide(page, { ride: RIDE });
    const { upload } = on(page).modal;
    await openPlan(page, on);

    await on(page).planner.do.uploadRide();
    await expect(upload.locators.planHint).toHaveText(
      english['upload.replacesPlan'].replace('{name}', PLAN.name),
    );
    await expect(upload()).toHaveAccessibleDescription(/Swabian Alb/);
    await on(page).a11y.check('upload of the ride of a plan');
    await expect(upload.locators.name).toHaveValue(PLAN.name);
    await upload.do.pickFile(RECORDING);
    await upload.do.submit();

    await expect(upload()).toBeHidden();
    await expectRideInPlaceOfPlan(page, on);
    expect(planApi.stored()).toEqual([]);
    // Nothing is asked: the rider has said which plan it was.
    await expect(on(page).modal.ridden.question()).toBeHidden();
    expect(rideOf(collectionApi)).toEqual([{ tourIds: [RIDE.id], planIds: [] }]);
    expect(uploads).toHaveLength(1);

    await page.goBack();
    await expect(on(page).detail()).toBeHidden();
    await expect(on(page).planner()).toBeHidden();
  },
);

staticTest('a ride in several recordings shows the done tours', async ({ on, page, planApi }) => {
  await acceptRide(page, { ride: RIDE });
  const { upload } = on(page).modal;
  await openPlan(page, on);

  await on(page).planner.do.uploadRide();
  await upload.do.pickFiles([RECORDING, { ...RECORDING, name: 'way-home.gpx' }]);
  await upload.do.submit();

  await expect(upload()).toBeHidden();
  await expect(on(page).planner()).toBeHidden();
  await expect(on(page).list.row(RIDE.name)()).toBeVisible();
  expect(planApi.stored()).toEqual([]);
});

staticTest(
  'an upload begun for a plan and closed leaves the plan alone',
  async ({ on, page, planApi }) => {
    await acceptRide(page, { ride: RIDE });
    const { upload } = on(page).modal;
    await openPlan(page, on);
    await on(page).planner.do.uploadRide();
    await upload.do.close();
    await expect(upload()).toBeHidden();
    await on(page).planner.do.close();

    await on(page).main.do.openUpload();
    await expect(upload.locators.name).toHaveValue('');
    await expect(upload.locators.planHint).toBeHidden();
    await expect(upload()).toHaveAccessibleDescription('');
    await upload.do.pickFile(RECORDING);
    await upload.do.submit();

    await expect(on(page).detail.locators.name).toHaveText(RIDE.name);
    await expect(on(page).plans.row(PLAN.name)).toHaveCount(1);
    expect(planApi.stored()).toEqual([PLAN]);
  },
);

staticTest.describe('while the API fails', () => {
  staticTest.use({
    allowedConsoleErrors: { matching: [/status of 500 .*\/api\/v1\/(tours|plans)/] },
  });

  staticTest('a plan whose ride is not stored stays a plan', async ({ on, page, planApi }) => {
    await page.route('**/api/v1/tours', (route) =>
      route.request().method() === 'POST'
        ? json(route, { status: 500, body: FAILED })
        : route.fallback(),
    );
    const { locators } = on(page).planner;
    await openPlan(page, on);

    await on(page).planner.do.markAsRidden();

    await expect(locators.save.error).toHaveText(english['errors.unexpected']);
    await expect(locators.buttons.markAsRidden).toBeEnabled();
    await expect(locators.stops).toHaveCount(2);
    expect(planApi.stored()).toEqual([PLAN]);
  });

  staticTest('a plan that stays behind its stored ride is said to', async ({ on, page }) => {
    await acceptRide(page, { ride: RIDE });
    await page.route(`**/api/v1/plans/${PLAN.id}`, (route) =>
      route.request().method() === 'DELETE'
        ? json(route, { status: 500, body: FAILED })
        : route.fallback(),
    );
    await openPlan(page, on);

    await on(page).planner.do.markAsRidden();

    await expect(on(page).main.locators.alerts).toHaveText(english['toast.planNotRemoved']);
    await expect(on(page).detail.locators.name).toHaveText(RIDE.name);
    await expect(on(page).plans.row(PLAN.name)).toHaveCount(1);
  });
});
