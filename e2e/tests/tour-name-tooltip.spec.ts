import { PLANNED_ROUTE, expect, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import { boxOf } from '../geometry';

// A long name is ellipsis-truncated in the sidebar; hovering reveals it through the title.

const LONG_NAME = 'Tegernsee round trip via Bad Wiessee and back over the hill and down again';
const PLAN_NAME = `Plan: ${LONG_NAME}`;

staticTest.use({
  mockAccount: {
    tours: [
      mockTour({
        id: '11111111-1111-4111-8111-111111111111',
        name: LONG_NAME,
        distance: 1044,
        durationSeconds: 53_400,
        elevationGain: 1000,
        elevationLoss: 13_120,
      }),
    ],
    plans: [
      mockPlan({
        id: '33333333-3333-4333-8333-333333333333',
        name: PLAN_NAME,
        route: { ...PLANNED_ROUTE, durationSeconds: 53_400 },
      }),
    ],
  },
});

staticTest('a truncated tour name carries the full raw name as its title', async ({ on, page }) => {
  await page.goto('/');
  await expect(on(page).main.locators.userMenu).toBeVisible();

  const name = on(page).list.row(LONG_NAME).locators.name;
  await expect(name).toHaveAttribute('title', LONG_NAME);

  // Among the results it needs none: the name is there in full.
  await on(page).list.do.search('Wiessee');
  await expect(on(page).search.hit(LONG_NAME)).toBeVisible();
});

staticTest('the cards say the whole name as well', async ({ on, page }) => {
  await page.goto('/');
  const { detail, list, planCard, plans } = on(page);
  await list.row(LONG_NAME).do.click();
  await expect(detail.locators.name).toHaveAttribute('title', LONG_NAME);
  await detail.do.close();
  await plans.do.pick(PLAN_NAME);
  await expect(planCard.locators.name).toHaveAttribute('title', PLAN_NAME);
});

staticTest('a long duration stays in one line on the card', async ({ on, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await on(page).list.row(LONG_NAME).do.click();
  const { duration, elevationLoss } = on(page).detail.locators.stats;
  await expect(duration).toHaveText('14 hrs 50 mins');
  expect((await boxOf(duration)).height).toBeLessThan(30);
  for (const value of [duration, elevationLoss]) {
    expect(await value.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  }
});
