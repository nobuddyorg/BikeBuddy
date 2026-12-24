import type { APIRequestContext } from '@playwright/test';
import { FOUND_PLACES, PLANNED_ROUTE } from '../fixtures/api-responses';
import { VIA, messagesIn } from '../fixtures/planner-journeys';
import { AFTER_UNDO_WINDOW, expect, fullstackTest } from './fullstack-test';
import { DEV_USER_ID, devUserBlobNames, devUserPlans, devUserTours, devUserTracks } from './store';

// One journey per way a plan reaches the store or leaves it; the planner's own rules are static specs.

const english = messagesIn('en');
const FOUND_STOPS = FOUND_PLACES.map(({ lat, lon, name }) => ({ lat, lon, name }));

const storedPlanNames = async () => (await devUserPlans()).map(({ name }) => name).sort();

/** Saves the only stored plan under another name, as another device of the rider would. */
async function renameOnAnotherDevice(request: APIRequestContext, name: string) {
  const [{ id }] = await devUserPlans();
  const plan = (await (await request.get(`/api/v1/plans/${id}`)).json()) as object;
  const response = await request.put(`/api/v1/plans/${id}`, { data: { ...plan, name } });
  expect(response.status()).toBe(200);
}

fullstackTest('plan lifecycle: search → save → reload → change → ridden', async ({ on, page }) => {
  const { planner, plans, tabs } = on(page);
  await page.goto('/');
  await planner.do.open();
  await planner.do.searchPlace('Rüdesheim');
  await planner.do.pickPlace(0);
  await planner.do.searchPlace('Rüdesheim');
  await planner.do.pickPlace(1);
  await planner.do.setName('Down the Rhine');
  await planner.do.save();
  await expect(planner.locators.save.status).toHaveText(english['toast.planSaved']);
  expect(await devUserPlans()).toEqual([
    expect.objectContaining({
      name: 'Down the Rhine',
      stops: FOUND_STOPS,
      points: PLANNED_ROUTE.points,
    }),
  ]);

  await page.reload();
  await plans.do.open('Down the Rhine');
  await expect(planner.locators.stopPlaces).toHaveText(FOUND_STOPS.map(({ name }) => name));
  await expect(planner.locators.result.distance).toHaveText('86 km');

  await planner.do.tapMap(VIA);
  await planner.do.limitMotorway(0);
  await planner.do.setName('Down the Rhine, slowly');
  await expect(planner.locators.result.root).toBeVisible();
  await planner.do.save();
  await expect(planner.locators.save.status).toHaveText(english['toast.planSaved']);
  const [changed, ...others] = await devUserPlans();
  expect(others).toEqual([]);
  expect(changed).toMatchObject({ name: 'Down the Rhine, slowly', motorwayKm: 0 });
  expect(changed.stops).toHaveLength(3);

  await planner.do.markAsRidden();

  await expect(on(page).detail.locators.name).toHaveText('Down the Rhine, slowly');
  await expect(tabs.locators.done).toHaveAttribute('aria-selected', 'true');
  await expect(on(page).list.row('Down the Rhine, slowly')()).toBeVisible();
  expect(await devUserPlans()).toEqual([]);
  // Now a tour like any other: its own document, track and GPX file.
  const [tour] = await devUserTours();
  expect(tour.name).toBe('Down the Rhine, slowly');
  expect((await devUserTracks()).map(({ id, heatmapData }) => ({ id, heatmapData }))).toEqual([
    { id: tour.id, heatmapData: PLANNED_ROUTE.points },
  ]);
  expect(await devUserBlobNames()).toEqual([`gpx-files/${DEV_USER_ID}/${tour.id}.gpx`]);

  await page.reload();
  // The address names the tour, and opening it selects the done tab.
  await expect(on(page).detail.locators.name).toHaveText('Down the Rhine, slowly');
  await tabs.do.showPlanned();
  await expect(plans.locators.empty).toBeVisible();
  await tabs.do.showDone();
  await expect(on(page).list.locators.names).toHaveText(['Down the Rhine, slowly']);
});

fullstackTest('the uploaded recording takes the place of its plan', async ({ on, page, seed }) => {
  await seed.plan({ name: 'Taunus Loop' });
  const { upload } = on(page).modal;
  await page.goto('/');
  await on(page).plans.do.open('Taunus Loop');

  await on(page).planner.do.uploadRide();
  await expect(upload.locators.name).toHaveValue('Taunus Loop');
  await upload.do.pickFile({
    name: 'ride.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      '<?xml version="1.0"?><gpx version="1.1"><trk><trkseg>' +
        '<trkpt lat="50.1" lon="8.4"/><trkpt lat="50.2" lon="8.5"/>' +
        '</trkseg></trk></gpx>',
    ),
  });
  await upload.do.submit();

  await expect(on(page).detail.locators.name).toHaveText('Taunus Loop');
  await expect.poll(devUserPlans).toEqual([]);
  // The ride as recorded, not as planned.
  expect((await devUserTracks()).map(({ heatmapData }) => heatmapData)).toEqual([
    [
      [50.1, 8.4],
      [50.2, 8.5],
    ],
  ]);
});

fullstackTest('a deleted plan is gone after the Undo window', async ({ on, page, seed }) => {
  await seed.plan({ name: 'Taunus Loop' });
  await seed.plan({ name: 'Odenwald Loop' });
  await page.goto('/');
  await on(page).plans.do.open('Taunus Loop');

  await on(page).planner.do.deletePlan();

  await expect(on(page).main.locators.toasts).toContainText(english['toast.plansDeleted.one']);
  await expect(on(page).plans.row('Taunus Loop')).toHaveCount(0);
  await expect.poll(storedPlanNames, AFTER_UNDO_WINDOW).toEqual(['Odenwald Loop']);
  await page.reload();
  await on(page).tabs.do.showPlanned();
  await expect(on(page).plans.locators.rows).toContainText(['Odenwald Loop']);
});

fullstackTest.describe('a plan saved on another device meanwhile', () => {
  // The refused save's 409 is the expected answer, which the browser logs as a console error.
  fullstackTest.use({
    allowedConsoleErrors: { matching: [/status of 409 .*\/api\/v1\/plans\//] },
  });

  fullstackTest(
    'is not overwritten: the second save adds a plan',
    async ({ on, page, request, seed }) => {
      await seed.plan({ name: 'Taunus Loop' });
      const { do: interact, locators } = on(page).planner;
      await page.goto('/');
      await on(page).plans.do.open('Taunus Loop');
      await renameOnAnotherDevice(request, 'Taunus by night');
      await interact.setName('Taunus by day');

      await interact.save();

      await expect(locators.save.error).toHaveText(english['errors.planChanged']);
      expect(await storedPlanNames()).toEqual(['Taunus by night']);

      await interact.save();

      await expect(locators.save.status).toHaveText(english['toast.planSaved']);
      expect(await storedPlanNames()).toEqual(['Taunus by day', 'Taunus by night']);
      await page.reload();
      await on(page).tabs.do.showPlanned();
      await expect(on(page).plans.row('Taunus by day')).toBeVisible();
      await expect(on(page).plans.row('Taunus by night')).toBeVisible();
    },
  );
});
