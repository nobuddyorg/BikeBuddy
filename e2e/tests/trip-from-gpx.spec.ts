import type { Page } from '@playwright/test';
import { expect, json, mockPlan, staticTest } from '../fixtures/api-mocks';
import { english } from '../fixtures/collection-journeys';
import { gpxFile, northFrom } from '../fixtures/gpx-files';
import type { On } from '../fixtures/planner-journeys';
import type { SentLine } from '../fixtures/trip-api';

// "New trip" out of what is there already: GPX files, saved plans, a tap on the map.

const FIRST = gpxFile({ name: 'Stage 1', points: northFrom([47, 8], 40) });
const SECOND = gpxFile({ name: 'Stage 2', points: northFrom([47.36, 8], 30) });
const FAR_AWAY = gpxFile({ name: 'Stage 9', points: northFrom([51, 9], 20) });
const LONG = gpxFile({ name: 'All of it', points: northFrom([46, 8], 100) });
const BROKEN = { name: 'broken.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from('<gpx') };

const LAKE = mockPlan({ id: '33333333-3333-4333-8333-000000000001', name: 'To the lake' });
const BACK = mockPlan({
  id: '33333333-3333-4333-8333-000000000002',
  name: 'Back over the Alb',
  stops: [...LAKE.stops].reverse(),
});

async function openNewTrip(page: Page, on: On) {
  await page.goto('/');
  await on(page).tabs.do.showPlanned();
  await on(page).tripImport.do.open();
}

async function openGpx(page: Page, on: On) {
  await openNewTrip(page, on);
  await on(page).tripImport.locators.buttons.fromGpx.click();
  await expect(on(page).tripImport.gpx()).toBeVisible();
}

function sentLines(page: Page) {
  const lines: SentLine[] = [];
  page.on('request', (request) => {
    if (!request.url().endsWith('/routes') || request.method() !== 'POST') return;
    const body = request.postDataJSON() as SentLine;
    if (body.lineId) lines.push(body);
  });
  return lines;
}

staticTest.use({ mockAccount: { tours: [], trips: [], plans: [LAKE, BACK] } });

staticTest('files become days with stops, in riding order', async ({ on, page, collectionApi }) => {
  await openGpx(page, on);
  const { gpx } = on(page).tripImport;

  await gpx.pickFiles([SECOND, FIRST]);

  await expect(gpx.locators.files).toHaveText([/Stage 1\.gpx.*1 day/, /Stage 2\.gpx.*1 day/]);
  await on(page).a11y.check('GPX files for a trip');
  await gpx.locators.create.click();

  await expect(on(page).trip.locators.days).toHaveCount(2);
  const [trip] = collectionApi.storedTrips();
  expect(trip.days.every(({ lineId, stops }) => !lineId && stops.length > 0)).toBe(true);
  expect(trip.start.lat).toBe(47);
});

staticTest('a file can keep its line exactly', async ({ on, page, collectionApi }) => {
  const lines = sentLines(page);
  await openGpx(page, on);
  const { gpx } = on(page).tripImport;
  await gpx.pickFiles([FIRST]);
  await gpx.locators.exact.check();
  await gpx.locators.create.click();

  await expect(on(page).trip.locators.title).toHaveText('Stage 1');
  const [day] = collectionApi.storedTrips()[0].days;
  expect(lines.map(({ lineId }) => lineId)).toEqual([day.lineId]);
  expect(lines[0].points).toEqual(northFrom([47, 8], 40));
  expect(lines[0].heights).toHaveLength(lines[0].points.length);
  await expect(on(page).trip.dayHead(1)).toContainText('40 km');
});

staticTest('a long line is split into days', async ({ on, page }) => {
  await openGpx(page, on);
  const { gpx } = on(page).tripImport;
  await gpx.pickFiles([LONG]);
  await expect(gpx.locators.limit).toBeHidden();

  await gpx.splitAfter({ unit: 'km', value: 30 });

  await expect(gpx.locators.files).toContainText('4 days');
  await gpx.locators.create.click();
  await expect(on(page).trip.locators.days).toHaveCount(4);
});

staticTest('gaps and files that cannot be read are told', async ({ on, page }) => {
  await openGpx(page, on);
  const { gpx } = on(page).tripImport;
  await gpx.pickFiles([FIRST, FAR_AWAY, BROKEN]);

  await expect(gpx.locators.error).toContainText('broken.gpx');
  await expect(gpx.locators.files).toHaveCount(2);
  await expect(gpx.locators.notices).toContainText('The way there is now part of it.');
  await gpx.locators.exact.check();
  await expect(gpx.locators.notices).toContainText('The way there is missing.');

  await gpx.locators.remove.last().click();

  await expect(gpx.locators.notices).toBeHidden();
  await expect(gpx.locators.files).toHaveCount(1);
});

staticTest.describe('when a line cannot be stored', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of 400/] } });

  staticTest('there is no half trip', async ({ on, page, collectionApi }) => {
    await page.route('**/api/v1/collections/*/routes', (route) =>
      json(route, { status: 400, body: { error: 'errors.routeInvalid' } }),
    );
    await openGpx(page, on);
    const { gpx } = on(page).tripImport;
    await gpx.pickFiles([FIRST]);
    await gpx.locators.exact.check();
    await gpx.locators.create.click();

    await expect(gpx.locators.error).toHaveText(english['errors.routeInvalid']);
    expect(collectionApi.storedTrips()).toEqual([]);
  });
});

staticTest(
  'saved plans become days in the order they are tapped',
  async ({ on, page, collectionApi }) => {
    await openNewTrip(page, on);
    const { plans } = on(page).tripImport;
    await on(page).tripImport.locators.buttons.fromPlans.click();
    await expect(plans.locators.create).toBeHidden();

    await plans.plan(BACK.name).click();
    await plans.plan(LAKE.name).click();
    await expect(plans.plan(BACK.name)).toHaveText(/^1/);
    await on(page).a11y.check('plans for a trip');
    await plans.locators.create.click();

    await expect(on(page).trip.locators.days).toHaveCount(2);
    expect(collectionApi.storedTrips()[0].start.name).toBe('Augsburg');
  },
);

staticTest('selected plans become a trip', async ({ on, page }) => {
  await page.goto('/');
  await on(page).tabs.do.showPlanned();
  await on(page).list.do.enterSelectMode();
  await expect(on(page).trips.locators.buttons.fromSelected).toBeDisabled();
  await on(page).plans.row(LAKE.name).click();
  await on(page).trips.locators.buttons.fromSelected.click();
  await on(page).tripImport.plans.locators.create.click();

  await expect(on(page).trip.locators.days).toHaveCount(1);
});

staticTest('two taps on the map are a trip', async ({ on, page, collectionApi }) => {
  await openNewTrip(page, on);
  const { locators } = on(page).tripImport;
  await expect(locators.question).toHaveText(english['trip.whereStart']);

  await on(page).map.do.clickCentre();
  await expect(locators.question).toHaveText(english['trip.whereEnd']);
  await expect(locators.pins).toHaveCount(1);
  await expect(locators.sources).toBeHidden();
  await on(page).map.do.clickCentre({ right: 90, below: 40 });

  await expect(on(page).trip.locators.days).toHaveCount(1);
  expect(collectionApi.storedTrips()).toHaveLength(1);
});

staticTest('the start can be searched for and changed', async ({ on, page }) => {
  await openNewTrip(page, on);
  const { do: act, locators } = on(page).tripImport;
  await act.pickPlace('Rüdesheim');
  await expect(locators.chosenStart).toContainText('Rüdesheim');
  await on(page).a11y.check('start of a new trip');

  await locators.buttons.changeStart.click();

  await expect(locators.question).toHaveText(english['trip.whereStart']);
  await expect(locators.pins).toHaveCount(0);
  await locators.buttons.close.click();
  await expect(on(page).trips.locators.buttons.add).toBeFocused();
});

staticTest.describe('at the rider’s place', () => {
  staticTest.use({ geolocation: { latitude: 48.2, longitude: 8.1 }, permissions: ['geolocation'] });

  staticTest('the browser says where that is', async ({ on, page }) => {
    await openNewTrip(page, on);
    await on(page).tripImport.locators.buttons.useLocation.click();
    await expect(on(page).tripImport.locators.chosenStart).toContainText(
      english['trip.myLocation'],
    );
  });
});
