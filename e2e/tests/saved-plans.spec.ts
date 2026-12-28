import { readFileSync } from 'node:fs';
import { expect, json, mockPlan, PLANNED_ROUTE, staticTest } from '../fixtures/api-mocks';
import { FAILED, FOUND_PLACES } from '../fixtures/api-responses';
import {
  VIA,
  discardQuestion,
  messagesIn,
  openPlanner,
  planRoute,
  sentWishes,
  type On,
} from '../fixtures/planner-journeys';
import type { Page } from '@playwright/test';

const english = messagesIn('en');

const ALB = mockPlan({
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Swabian Alb',
  updatedAt: '2026-07-02T00:00:00.000Z',
});
const LAKE = mockPlan({
  id: '44444444-4444-4444-8444-444444444444',
  name: 'Around the lake',
  roundTrip: true,
  updatedAt: '2026-07-01T00:00:00.000Z',
});

const WITHOUT_TOLLS_AND_FERRIES = { hasToll: false, hasFerry: false, tolls: [], ferries: [] };

async function openAlb(page: Page, on: On) {
  await page.goto('/');
  await on(page).plans.do.open(ALB.name);
  await expect(on(page).planner.locators.result.root).toBeVisible();
}

staticTest.describe('saving a new plan', () => {
  staticTest('takes no typing and lists it among the plans', async ({ on, page, planApi }) => {
    const { locators } = on(page).planner;
    await openPlanner(page, on);
    await on(page).planner.do.searchPlace('Rüdesheim');
    await on(page).planner.do.pickPlace(0);
    await on(page).planner.do.searchPlace('Rüdesheim');
    await on(page).planner.do.pickPlace(1);
    await expect(locators.save.name).toHaveAttribute(
      'placeholder',
      'Rüdesheim – Rüdesheim am Rhein',
    );
    await expect(locators.offered.delete).not.toBeAttached();

    await on(page).planner.do.save();

    await expect(locators.save.status).toHaveText(english['toast.planSaved']);
    await expect(locators.save.name).toHaveValue('Rüdesheim – Rüdesheim am Rhein');
    await expect(locators.title).toHaveText('Rüdesheim – Rüdesheim am Rhein');
    await expect(locators.offered.delete).toBeAttached();
    expect(planApi.stored()).toEqual([
      {
        id: expect.any(String),
        name: 'Rüdesheim – Rüdesheim am Rhein',
        stops: FOUND_PLACES.map(({ lat, lon, name }) => ({ lat, lon, name })),
        motorwayKm: 20,
        curvy: true,
        roundTrip: false,
        avoidTolls: false,
        avoidFerries: false,
        route: { ...PLANNED_ROUTE, ...WITHOUT_TOLLS_AND_FERRIES },
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
    ]);

    // Stored as it is, the plan makes way for the next one.
    await on(page).planner.do.close();
    await expect(on(page).plans()).toBeVisible();
    await expect(on(page).plans.locators.rows).toHaveText([
      /^Rüdesheim – Rüdesheim am Rhein86 km · 1 hr 35 mins · changed \d/,
    ]);
    await expect(locators.offer).toHaveText(english['planner.open']);
    await on(page).planner.do.open();
    await expect(locators.stops).toHaveCount(0);
  });

  staticTest.describe('while the API fails', () => {
    staticTest.use({ allowedConsoleErrors: { matching: [/status of 500 .*\/api\/v1\/plans/] } });

    staticTest('keeps it on screen for another try', async ({ on, page, planApi }) => {
      await page.route('**/api/v1/plans', (route) =>
        route.request().method() === 'POST'
          ? json(route, { status: 500, body: FAILED })
          : route.fallback(),
      );
      const { locators } = on(page).planner;
      await planRoute(page, on);
      await on(page).planner.do.setName('Evening ride');

      await on(page).planner.do.save();

      await expect(locators.save.error).toHaveText(english['errors.unexpected']);
      await expect(locators.offered.delete).not.toBeAttached();
      await expect(locators.stops).toHaveCount(2);
      await page.unroute('**/api/v1/plans');
      await page.route('**/api/v1/plans', (route) =>
        json(route, planApi.create(route.request().postDataJSON() as typeof ALB)),
      );

      await on(page).planner.do.save();

      await expect(locators.offered.delete).toBeAttached();
      await expect(locators.save.error).toBeHidden();
      expect(planApi.stored().map(({ name }) => name)).toEqual(['Evening ride']);
    });
  });
});

staticTest.describe('a saved plan', () => {
  staticTest.use({ mockAccount: { tours: [], plans: [LAKE, ALB] } });

  for (const colorScheme of ['light', 'dark'] as const) {
    staticTest(`opens in ${colorScheme} mode as it was stored`, async ({ on, page }) => {
      await page.emulateMedia({ colorScheme });
      const wishes = sentWishes(page);
      const { locators } = on(page).planner;

      await openAlb(page, on);

      await expect(locators.title).toHaveText(ALB.name);
      await expect(locators.title).toHaveAttribute('title', ALB.name);
      await expect(locators.stopPlaces).toHaveText(['Schwäbisch Gmünd', 'Augsburg']);
      await expect(locators.save.name).toHaveValue(ALB.name);
      await expect(locators.result.distance).toHaveText('86 km');
      await expect(on(page).map()).toHaveAttribute(
        'data-planned-points',
        String(PLANNED_ROUTE.points.length),
      );
      await expect(on(page).map()).toHaveAttribute('data-tiles', colorScheme);
      await expect(locators.offered.delete).toBeAttached();
      await on(page).a11y.check(`saved plan in ${colorScheme} mode`);
      // The stored route is shown: the shared routing server is not asked.
      expect(wishes).toEqual([]);
    });
  }

  staticTest('downloads under its name as it is now', async ({ on, page }) => {
    await openAlb(page, on);
    const downloadPromise = page.waitForEvent('download');
    await on(page).planner.do.setName('Alb: day 1');

    await on(page).planner.do.downloadGpx();

    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('Alb_day_1.gpx');
    // Its places are in it, but for the start, which can be the rider's home.
    const gpx = readFileSync(await download.path(), 'utf8');
    expect(gpx.match(/<wpt.*<\/wpt>/g)).toEqual([expect.stringContaining('<name>Augsburg</name>')]);
  });

  staticTest('is changed and saved again, twice', async ({ on, page, planApi }) => {
    const { locators } = on(page).planner;
    await openAlb(page, on);

    await on(page).planner.do.setName('Swabian Alb, slowly');
    await on(page).planner.do.limitMotorway(0);
    await expect(locators.result.root).toBeVisible();
    await on(page).planner.do.save();
    await expect(locators.save.status).toHaveText(english['toast.planSaved']);
    await on(page).planner.do.makeRoundTrip();
    await expect(locators.save.status).toBeEmpty();
    await expect(locators.result.root).toBeVisible();
    // A save over the first one, which the API refuses unless the page knows the new version.
    await on(page).planner.do.save();
    await expect(locators.save.status).toHaveText(english['toast.planSaved']);

    await expect(locators.save.error).toBeHidden();
    expect(planApi.stored()).toEqual([
      LAKE,
      {
        ...ALB,
        name: 'Swabian Alb, slowly',
        motorwayKm: 0,
        roundTrip: true,
        route: { ...ALB.route, ...WITHOUT_TOLLS_AND_FERRIES },
        updatedAt: expect.any(String),
      },
    ]);
    await on(page).planner.do.close();
    await expect(on(page).plans.locators.rows).toContainText([
      'Swabian Alb, slowly',
      'Around the lake',
    ]);
  });

  staticTest('is back on its card when the planner closes', async ({ on, page }) => {
    const { planCard, planner, plans } = on(page);
    await openAlb(page, on);
    await planner.do.setName('Alb in May');
    await planner.do.save();
    await expect(planner.locators.save.status).toHaveText(english['toast.planSaved']);

    await planner.do.close();

    await expect(planCard.locators.name).toHaveText('Alb in May');
    await expect(planCard.locators.name).toBeFocused();
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
    await page.goBack();
    await expect(planCard()).toBeHidden();
    await expect(plans.row('Alb in May')).toBeFocused();
  });

  staticTest('stays closed when the rail leads elsewhere', async ({ on, page }) => {
    const { collections, planCard, places, planner } = on(page);
    await openAlb(page, on);
    await places.locators.buttons.collections.click();
    await expect(planner()).toBeHidden();
    await expect(collections()).toBeVisible();
    await expect(planCard()).toBeHidden();
  });

  staticTest.describe('on a phone', () => {
    staticTest.use({ viewport: { width: 390, height: 844 } });

    staticTest('is back in the list when the planner closes', async ({ on, page }) => {
      await openAlb(page, on);

      await on(page).planner.do.close();

      await expect(on(page).planCard()).toBeHidden();
      await expect(on(page).plans.row(ALB.name)).toBeFocused();
    });
  });

  staticTest('makes way for a new one without a question', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openAlb(page, on);

    await on(page).planner.do.startNewPlan();

    await expect(locators.stops).toHaveCount(0);
    await expect(locators.title).toHaveText(english['planner.title']);
    await expect(on(page).modal.confirm()).toBeHidden();
    await expect(locators.pins).toHaveCount(0);
    await expect(locators.result.root).toBeHidden();
    await expect(locators.save.form).toBeHidden();
    await expect(locators.offered.delete).not.toBeAttached();
    await expect(locators.offered.newPlan).not.toBeAttached();
    await expect(locators.hint).toBeVisible();
    await expect(on(page).map()).toHaveAttribute('data-planned-points', '0');
  });

  staticTest('with unsaved changes asks before a new one', async ({ on, page, planApi }) => {
    const { locators } = on(page).planner;
    const { confirm } = on(page).modal;
    await openAlb(page, on);
    await on(page).planner.do.tapMap(VIA);
    await expect(locators.stops).toHaveCount(3);

    await on(page).planner.do.startNewPlan();
    await expect(confirm.locators.message).toHaveText(discardQuestion(ALB.name));
    await on(page).a11y.check('unsaved changes of a plan');
    await confirm.do.dismiss();
    await expect(confirm()).toBeHidden();
    await expect(locators.stops).toHaveCount(3);

    await on(page).planner.do.startNewPlan();
    await confirm.do.confirm();
    await expect(locators.stops).toHaveCount(0);
    await expect(locators.offered.delete).not.toBeAttached();
    expect(planApi.stored()).toEqual([LAKE, ALB]);
  });

  staticTest('goes on half changed when it is picked again', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openAlb(page, on);
    // Offered beside the figures only while there is something to save.
    await expect(locators.buttons.save).toBeHidden();
    await on(page).planner.do.tapMap(VIA);
    await expect(locators.stops).toHaveCount(3);
    await expect(locators.buttons.save).toBeInViewport({ ratio: 1 });
    await on(page).planner.do.close();
    await expect(on(page).plans.locators.rows).toContainText([
      `${ALB.name}86 km · 1 hr 35 mins · ${english['plans.unsaved']}`,
      /changed \d/,
    ]);

    await on(page).plans.do.open(ALB.name);

    await expect(on(page).modal.confirm()).toBeHidden();
    await expect(locators.stops).toHaveCount(3);
    await expect(locators.title).toHaveText(ALB.name);
  });

  staticTest('stays as it is beside a variant of it', async ({ on, page, planApi }) => {
    const { locators } = on(page).planner;
    await openAlb(page, on);
    await on(page).planner.do.setName('Alb without motorway');
    await on(page).planner.do.limitMotorway(0);
    await expect(locators.result.root).toBeVisible();

    await on(page).planner.do.saveAsNew();

    await expect(locators.save.status).toHaveText(english['toast.planSaved']);
    await expect(locators.title).toHaveText('Alb without motorway');
    await expect(locators.buttons.menu).toBeFocused();
    expect(planApi.stored()).toEqual([
      LAKE,
      ALB,
      expect.objectContaining({ name: 'Alb without motorway', motorwayKm: 0 }),
    ]);
    // From here on it is the variant that is changed.
    await on(page).planner.do.setName('Alb, small roads');
    await on(page).planner.do.save();
    await expect(locators.title).toHaveText('Alb, small roads');
    expect(planApi.stored().map(({ name }) => name)).toEqual([
      LAKE.name,
      ALB.name,
      'Alb, small roads',
    ]);
    await on(page).planner.do.close();
    await expect(on(page).planCard.locators.name).toHaveText('Alb, small roads');
  });

  staticTest('asks before it replaces an unsaved draft', async ({ on, page }) => {
    const { locators } = on(page).planner;
    const { confirm } = on(page).modal;
    await planRoute(page, on);
    await on(page).planner.do.close();
    await expect(locators.offer).toHaveText(english['planner.resume']);
    // No row shows it, so a notice does, with the way back.
    const { toastActions, toasts } = on(page).main.locators;
    await expect(toasts).toContainText(english['toast.planUnsaved']);
    await toastActions.click();
    await expect(locators.stops).toHaveCount(2);
    await expect(toasts).toHaveCount(0);
    await on(page).planner.do.close();
    await expect(toasts).toHaveCount(1);
    await on(page).planner.do.open();
    await expect(toasts).toHaveCount(0);
    await on(page).planner.do.close();

    await on(page).plans.do.pick(LAKE.name);
    await on(page).planCard.do.edit();
    // The draft in question, not the plan just tapped.
    await expect(confirm.locators.message).toHaveText(discardQuestion('Planned route'));
    await confirm.do.dismiss();
    await expect(confirm()).toBeHidden();
    await expect(on(page).planner()).toBeHidden();
    await expect(locators.offer).toHaveText(english['planner.resume']);

    await on(page).planCard.do.edit();
    await confirm.do.confirm();
    await expect(on(page).planner()).toBeVisible();
    await expect(locators.save.name).toHaveValue(LAKE.name);
    await expect(locators.roundTrip).toBeChecked();
  });
});

staticTest.describe('a plan changed on another device', () => {
  staticTest.use({
    mockAccount: { tours: [], plans: [ALB] },
    allowedConsoleErrors: { matching: [/status of (404|409) .*\/api\/v1\/plans\//] },
  });

  staticTest('is kept, and a second save adds a plan of its own', async ({ on, page, planApi }) => {
    const { locators } = on(page).planner;
    await openAlb(page, on);
    planApi.change(ALB.id, { ...ALB, name: 'Swabian Alb by night' });
    await on(page).planner.do.setName('Swabian Alb by day');

    await on(page).planner.do.save();

    await expect(locators.save.error).toHaveText(english['errors.planChanged']);
    await expect(locators.offered.delete).not.toBeAttached();
    await expect(locators.title).toHaveText(english['planner.title']);
    await expect(locators.save.name).toHaveValue('Swabian Alb by day');
    await on(page).main.do.scrollToTop();
    await on(page).a11y.check('plan changed on another device');
    expect(planApi.stored().map(({ name }) => name)).toEqual(['Swabian Alb by night']);

    await on(page).planner.do.save();

    await expect(locators.offered.delete).toBeAttached();
    await expect(locators.save.error).toBeHidden();
    expect(planApi.stored().map(({ name }) => name)).toEqual([
      'Swabian Alb by night',
      'Swabian Alb by day',
    ]);
    await on(page).planner.do.close();
    await expect(on(page).plans.locators.rows).toContainText([
      'Swabian Alb by day',
      'Swabian Alb by night',
    ]);
  });

  staticTest('and deleted there leaves the list when opened', async ({ on, page, planApi }) => {
    await page.goto('/');
    await expect(on(page).plans.locators.rows).toHaveCount(1);
    planApi.remove(ALB.id);

    await on(page).plans.do.pick(ALB.name);

    await expect(on(page).main.locators.alerts).toHaveText(english['errors.planNotFound']);
    await expect(on(page).plans.locators.empty).toBeVisible();
    await expect(on(page).planCard()).toBeHidden();
    await expect(on(page).planner()).toBeHidden();
  });
});
