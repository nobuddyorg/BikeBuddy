import type { Page } from '@playwright/test';
import { expect, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import { PLANNED_ROUTE } from '../fixtures/api-responses';
import { gate, type On } from '../fixtures/planner-journeys';
import { RECORDING, acceptRide } from '../fixtures/ride-upload';

// The ride lies where its plan did, so the map has no reason to show all tours in between (#833).

const ALB = mockPlan({ id: '33333333-3333-4333-8333-333333333333', name: 'Swabian Alb' });
const RIDE = mockTour({
  id: '11111111-1111-4111-8111-111111111111',
  name: ALB.name,
  heatmapData: PLANNED_ROUTE.points,
});
/** Far apart: to show both, the map has to zoom out. */
const FAR_AWAY = [
  mockTour({
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Coastal run',
    heatmapData: [
      [54.3, 10.1],
      [54.1, 12.1],
    ],
  }),
  mockTour({
    id: '55555555-5555-4555-8555-555555555555',
    name: 'Tuscan hills',
    heatmapData: [
      [43.3, 11.1],
      [43.1, 11.7],
    ],
  }),
];

staticTest.use({
  viewport: { width: 1280, height: 800 },
  mockAccount: { tours: FAR_AWAY, plans: [ALB] },
});

/** Each up to its last step, which stores the ride. */
const JOURNEYS: {
  from: string;
  open: (page: Page, on: On) => Promise<void>;
  ride: (page: Page, on: On) => Promise<void>;
}[] = [
  {
    from: 'its card',
    open: (page, on) => on(page).plans.do.pick(ALB.name),
    ride: async (page, on) => {
      const { modal, planCard } = on(page);
      await planCard.do.openMenu();
      await planCard.locators.buttons.markDone.click();
      await modal.confirm.do.confirm();
    },
  },
  {
    from: 'its card, with a recording',
    open: (page, on) => on(page).plans.do.pick(ALB.name),
    ride: async (page, on) => {
      const { modal, planCard } = on(page);
      await planCard.do.openMenu();
      await planCard.locators.buttons.uploadRide.click();
      await modal.upload.do.pickFile(RECORDING);
      await modal.upload.do.submit();
    },
  },
  {
    from: 'the planner',
    open: (page, on) => on(page).plans.do.open(ALB.name),
    ride: (page, on) => on(page).planner.do.markAsRidden(),
  },
];

for (const { from, open, ride } of JOURNEYS) {
  staticTest(`a plan ridden from ${from} leaves the map where it is`, async ({ on, page }) => {
    await acceptRide(page, { ride: RIDE, tours: FAR_AWAY });
    // Until then the map shows what was left of the plan.
    const read = gate();
    await page.route(`**/api/v1/tours/${RIDE.id}`, async (route) => {
      await read.opened;
      return route.fallback();
    });
    const { detail, map } = on(page);
    await page.goto('/');
    await expect(map()).toHaveAttribute('data-route-lines', String(FAR_AWAY.length));
    const zoomOnAll = await map.do.settle();
    await open(page, on);
    await expect(map()).not.toHaveAttribute('data-zoom', zoomOnAll);
    const zoomOnPlan = await map.do.settle();

    await ride(page, on);

    await expect(detail.locators.name).toHaveText(RIDE.name);
    expect(await map.do.settle()).toBe(zoomOnPlan);
    read.open();
    await expect(map()).toHaveAttribute('data-route-lines', '1');
    expect(Number(await map.do.settle())).toBeGreaterThan(Number(zoomOnAll));
  });
}
