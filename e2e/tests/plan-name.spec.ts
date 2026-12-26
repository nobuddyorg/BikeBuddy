import type { Page } from '@playwright/test';
import { expect, json, mockPlan, staticTest } from '../fixtures/api-mocks';
import { placesAnswer } from '../fixtures/api-responses';
import {
  PLACES_URL,
  gate,
  messagesIn,
  openPlanner,
  planRoute,
  type Lookup,
  type On,
} from '../fixtures/planner-journeys';
import { boxOf } from '../geometry';

// A plan is called what the rider types, or after its stops, and its name is the planner's heading.

const english = messagesIn('en');

const THERE = 'Rüdesheim – Rüdesheim am Rhein';
const BACK = 'Rüdesheim am Rhein – Rüdesheim';

async function saveBetweenFoundPlaces(page: Page, on: On) {
  await openPlanner(page, on);
  for (const place of [0, 1]) {
    await on(page).planner.do.searchPlace('Rüdesheim');
    await on(page).planner.do.pickPlace(place);
  }
  await on(page).planner.do.save();
  await expect(on(page).planner.locators.title).toHaveText(THERE);
}

staticTest('a suggested name follows the stops', async ({ on, page, planApi }) => {
  const { locators } = on(page).planner;
  await saveBetweenFoundPlaces(page, on);

  await on(page).planner.do.reverse();

  await expect(locators.save.name).toHaveValue(BACK);
  await on(page).planner.do.save();
  await expect(locators.title).toHaveText(BACK);
  await expect(locators.save.status).toHaveText(english['toast.planSaved']);
  expect(planApi.stored().map(({ name }) => name)).toEqual([BACK]);

  // Opened again, it still does.
  await on(page).planner.do.close();
  await on(page).plans.do.open(BACK);
  await on(page).planner.do.reverse();
  await expect(locators.save.name).toHaveValue(THERE);
});

staticTest('a name of the rider stays when the stops change', async ({ on, page }) => {
  const { locators } = on(page).planner;
  await saveBetweenFoundPlaces(page, on);
  await on(page).planner.do.setName('Along the Rhine');

  await on(page).planner.do.reverse();

  await expect(locators.save.name).toHaveAttribute('placeholder', BACK);
  await expect(locators.save.name).toHaveValue('Along the Rhine');
});

staticTest('places named after saving leave a stored plan as it is', async ({ on, page }) => {
  const named = gate();
  const { locators } = on(page).planner;
  await page.route(PLACES_URL, async (route) => {
    const { at } = route.request().postDataJSON() as Lookup;
    await named.opened;
    return json(route, {
      body: placesAnswer([{ name: 'Forest car park', detail: 'Bayern', ...at! }]),
    });
  });
  await planRoute(page, on);
  await on(page).planner.do.save();
  await expect(locators.title).toHaveText(english['planner.gpxName']);

  named.open();

  await expect(locators.stopPlaces).toHaveText(['Forest car park', 'Forest car park']);
  await expect(locators.save.name).toHaveValue(english['planner.gpxName']);
  await on(page).planner.do.close();
  await expect(locators.offer).toHaveText(english['planner.open']);
});

staticTest.describe('a changed plan', () => {
  const ALB = mockPlan({
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Schwäbisch Gmünd – Augsburg',
  });
  staticTest.use({ mockAccount: { tours: [], plans: [ALB] } });

  staticTest('is saved although a place gets its name meanwhile', async ({ on, page }) => {
    const named = gate();
    const answer = gate();
    const { locators } = on(page).planner;
    await page.route(PLACES_URL, async (route) => {
      const { at } = route.request().postDataJSON() as Lookup;
      await named.opened;
      return json(route, {
        body: placesAnswer([{ name: 'Forest car park', detail: 'Bayern', ...at! }]),
      });
    });
    await page.goto('/');
    await on(page).plans.do.open(ALB.name);
    // The map zooms to the plan first, and the pin moves with it.
    await on(page).map.do.settle();
    await on(page).planner.do.dragPin({ index: 1, dx: 40, dy: 40 });
    await expect(locators.save.name).toHaveValue(english['planner.gpxName']);
    await page.route(`**/api/v1/plans/${ALB.id}`, async (route) => {
      await answer.opened;
      return route.fallback();
    });
    await on(page).planner.do.save();

    named.open();
    await expect(locators.stopPlaces.last()).toHaveText('Forest car park');
    answer.open();

    await expect(locators.save.status).toHaveText(english['toast.planSaved']);
    await expect(locators.save.name).toHaveValue(english['planner.gpxName']);
    await on(page).planner.do.close();
    await expect(locators.offer).toHaveText(english['planner.open']);
  });
});

staticTest.describe('on a phone', () => {
  const LONG = mockPlan({
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Taunus and Feldberg, then down the Lahn valley to the Rhine and back',
  });
  staticTest.use({
    viewport: { width: 390, height: 844 },
    mockAccount: { tours: [], plans: [LONG] },
  });

  staticTest('a long name keeps to the head and beside its button', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await page.goto('/');
    await on(page).plans.do.open(LONG.name);

    await expect(locators.title).toBeFocused();
    const title = await boxOf(locators.title);
    const newPlan = await boxOf(locators.buttons.newPlan);
    expect(title.y).toBeGreaterThanOrEqual(0);
    expect(title.y + title.height).toBeLessThanOrEqual(60);
    expect(title.x + title.width).toBeLessThanOrEqual(newPlan.x);
    expect(newPlan.y).toBeLessThan(title.y + title.height);
  });
});
