import {
  expect,
  json,
  mockPlan,
  PLANNED_ROUTE,
  ROUTE_NOT_FOUND,
  staticTest,
} from '../fixtures/api-mocks';
import { PLAN_URL, VIA, gate, messagesIn, planRoute, type On } from '../fixtures/planner-journeys';
import { boxOf, takesEveryTap } from '../geometry';
import type { Page } from '@playwright/test';

// What a change does to the route shows where the rider is: the figures in one line at the lower
// edge, however long the list of stops, and the old line on the map until the new one is there.

const english = messagesIn('en');

const VILLAGES = mockPlan({
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Villages',
  stops: Array.from({ length: 10 }, (_, index) => ({
    lat: 48.5 + index * 0.05,
    lon: 9.5 + (index % 3) * 0.1,
    name: `Village ${index + 1}`,
  })),
});

async function openVillages(page: Page, on: On) {
  await page.goto('/');
  await on(page).plans.do.open(VILLAGES.name);
  await expect(on(page).planner.locators.result.root).toBeVisible();
}

for (const { screen, viewport, mostHeight } of [
  { screen: 'a phone', viewport: { width: 390, height: 844 }, mostHeight: 61 },
  { screen: 'a small phone', viewport: { width: 320, height: 568 }, mostHeight: 74 },
  { screen: 'a phone held sideways', viewport: { width: 844, height: 390 }, mostHeight: 61 },
  { screen: 'a desktop', viewport: { width: 1280, height: 800 }, mostHeight: 61 },
]) {
  staticTest.describe(`ten stops on ${screen}`, () => {
    staticTest.use({ viewport, mockAccount: { tours: [], plans: [VILLAGES] } });

    staticTest('leave the figures in view, and they leave the stops', async ({ on, page }) => {
      const { locators } = on(page).planner;
      const { distance, duration, motorway } = locators.result;
      await openVillages(page, on);

      for (const figure of [distance, duration, motorway]) {
        await expect(figure).toBeInViewport({ ratio: 1 });
        expect(await takesEveryTap(figure)).toBe(true);
      }
      expect((await boxOf(locators.outcome)).height).toBeLessThanOrEqual(mostHeight);

      // The last stop comes clear of them, by the keyboard and selected.
      await locators.stopMains.last().focus();
      expect(await takesEveryTap(locators.stopMains.last())).toBe(true);
      await page.keyboard.press('Enter');
      await expect(locators.selection.root).toBeVisible();
      expect(await takesEveryTap(locators.stopMains.last())).toBe(true);
      expect(await takesEveryTap(distance)).toBe(true);
    });

    staticTest('scroll clear of the figures while one is dragged', async ({ on, page }) => {
      const { locators } = on(page).planner;
      await openVillages(page, on);
      const grip = await boxOf(locators.stopGrips.first());
      const line = await boxOf(locators.outcome);
      await page.mouse.move(grip.x + 20, grip.y + 20);
      await page.mouse.down();

      await page.mouse.move(grip.x + 20, line.y - 2, { steps: 5 });

      await expect(locators.stops.first()).toContainText('Destination');
      const bottomOfList = async () => {
        const last = await boxOf(locators.stops.nth(8));
        return last.y + last.height;
      };
      await expect.poll(bottomOfList).toBeLessThanOrEqual(line.y + 1);
      await on(page).planner.do.releaseStop();
      await expect(locators.stopPlaces.last()).toHaveText('Village 1');
    });
  });
}

staticTest('a route over the motorway limit stands out in the line', async ({ on, page }) => {
  const { motorway, overLimit } = on(page).planner.locators.result;
  const colour = () => motorway.evaluate((figure) => getComputedStyle(figure).color);
  await planRoute(page, on);
  const quiet = await colour();
  await page.route(PLAN_URL, (route) =>
    json(route, { body: { ...PLANNED_ROUTE, withinMotorwayLimit: false } }),
  );

  await on(page).planner.do.makeRoundTrip();

  await expect(overLimit).toBeVisible();
  await expect(overLimit).toHaveText(english['planner.overLimit']);
  expect(await colour()).not.toBe(quiet);
  await on(page).a11y.check('a route over the motorway limit');

  // The search for another route says nothing about the limit yet.
  await on(page).planner.do.tapMap(VIA);
  await expect(overLimit).toBeHidden();
});

staticTest.describe('while a new route is calculated', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of 400/] } });

  staticTest('the old line stays, pale, and goes if there is none', async ({ on, page }) => {
    const { locators } = on(page).planner;
    const lineStrength = () => on(page).map.do.lineStrength();
    const plannedPoints = String(PLANNED_ROUTE.points.length);
    await planRoute(page, on);
    const strength = await lineStrength();
    const [found, refused] = [gate(), gate()];
    await page.route(PLAN_URL, async (route) => {
      await refused.opened;
      return json(route, { status: 400, body: ROUTE_NOT_FOUND });
    });
    await page.route(
      PLAN_URL,
      async (route) => {
        await found.opened;
        return json(route, { body: PLANNED_ROUTE });
      },
      { times: 1 },
    );

    await on(page).planner.do.tapMap(VIA);

    await expect(locators.busy).toBeVisible();
    await expect(on(page).map()).toHaveAttribute('data-planned-points', plannedPoints);
    await expect.poll(lineStrength).toBeLessThan(strength / 2);
    expect(await lineStrength()).toBeGreaterThan(0);
    // It is no longer the plan's route.
    await expect(locators.offered.downloadGpx).not.toBeAttached();

    found.open();
    await expect.poll(lineStrength).toBe(strength);

    await on(page).planner.do.makeRoundTrip();
    await expect.poll(lineStrength).toBeLessThan(strength / 2);
    refused.open();
    await expect(locators.error).toBeVisible();
    await expect(on(page).map()).toHaveAttribute('data-planned-points', '0');
  });

  staticTest('nothing stays of a line with too few stops', async ({ on, page }) => {
    await planRoute(page, on);

    await on(page).planner.do.removeStop(1);

    await expect(on(page).map()).toHaveAttribute('data-planned-points', '0');
  });
});
