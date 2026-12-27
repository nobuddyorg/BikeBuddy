import type { Page, Route } from '@playwright/test';
import type { MockTrip } from '../fixtures/collection-api';
import { expect, json, staticTest } from '../fixtures/api-mocks';
import { english } from '../fixtures/collection-journeys';
import { gate } from '../fixtures/planner-journeys';
import { accountWith, dayOf, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { WEEKEND } from '../fixtures/trips';

// What comes late, a screen that loads or an answer, takes nothing from what the rider has gone on to.

const DAY_ROUTES = '**/api/v1/collections/*/routes';
const PLACE_LOOKUPS = '**/api/v1/places/lookup';
const dayIdOf = (route: Route) => (route.request().postDataJSON() as { dayId: string }).dayId;
const TRIP = `**/api/v1/collections/${WEEKEND.id}`;

/** Holds the answers to these requests back, or a module that loads. */
async function holdBack(page: Page, { url, method = 'GET' }: { url: string; method?: string }) {
  const { open, opened } = gate();
  await page.route(url, async (route) => {
    if (route.request().method() === method) await opened;
    await route.fallback();
  });
  return open;
}

/** Until the page has run this module, and with it what waited for it. */
const whenLoaded = (page: Page, path: string) => page.evaluate(`import('${path}').then(() => {})`);

staticTest.use({ mockAccount: accountWith(WEEKEND) });

staticTest('a dialog that loads late stays closed once its trip is', async ({ on, page }) => {
  const load = await holdBack(page, { url: '**/ui/tripExport.js' });
  await openTrip(page, { on, trip: WEEKEND });
  await on(page).tripExport.do.open();
  await on(page).trip.do.close();
  load();
  await whenLoaded(page, '/ui/tripExport.js');
  await expect(on(page).tripExport()).toBeHidden();
});

staticTest('a way to a new trip that loads late stays closed as well', async ({ on, page }) => {
  const load = await holdBack(page, { url: '**/ui/tripFromText.js' });
  await page.goto('/');
  await on(page).tabs.do.showPlanned();
  const { tripImport } = on(page);
  await tripImport.do.open();
  await tripImport.locators.buttons.fromText.click();
  await tripImport.locators.buttons.close.click();
  load();
  await whenLoaded(page, '/ui/tripFromText.js');
  await expect(tripImport.text()).toBeHidden();
});

staticTest('a hotel stays selected when its trip has been read again', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  await on(page).trip.do.close();
  const read = await holdBack(page, { url: TRIP });
  await on(page).trips.do.open(WEEKEND.name);
  const { details, hotel } = on(page).tripNight(2).locators;
  await hotel.click();
  await expect(details).toBeVisible();
  const answered = page.waitForResponse(TRIP);
  read();
  await (await answered).finished();
  await expect(details).toBeVisible();
});

staticTest('a picture does not open over another dialog', async ({ collectionApi, on, page }) => {
  collectionApi.forgetRoutes();
  const calculate = await holdBack(page, { url: DAY_ROUTES, method: 'POST' });
  await openTrip(page, { on, trip: WEEKEND });
  const { main, modal, stay, tripExport } = on(page);
  const notice = main.locators.toasts.filter({ hasText: english['trip.calculating'] });
  await tripExport.do.openPicture();
  await expect(notice).toBeVisible();
  await stay.do.open(1);
  await expect(stay()).toBeVisible();
  calculate();
  await expect(notice).toBeHidden({ timeout: 20_000 });
  await expect(stay()).toBeVisible();
  await expect(modal.share()).toBeHidden();
});

staticTest('a copy does not take the place of an open dialog', async ({ on, page }) => {
  const store = await holdBack(page, { url: '**/api/v1/collections', method: 'POST' });
  await openTrip(page, { on, trip: WEEKEND });
  const { main, stay, trip, tripExport } = on(page);
  await tripExport.do.copyTrip();
  await expect(main.locators.toasts).toHaveCount(1);
  await stay.do.open(1);
  await expect(stay()).toBeVisible();
  store();
  await expect(main.locators.toasts).toHaveCount(0);
  await expect(stay()).toBeVisible();
  await expect(trip.locators.title).toHaveText(WEEKEND.name);
});

staticTest('a name that comes late is no step for Undo', async ({ on, page }) => {
  const { open, opened } = gate();
  const asked: unknown[] = [];
  await page.route(PLACE_LOOKUPS, async (route) => {
    asked.push(route.request().postDataJSON());
    await opened;
    await json(route, {
      body: { places: [{ name: 'Weiler', detail: 'Alsace', lat: 49, lon: 7.9 }] },
    });
  });
  // Before the page draws anything: for a moment the new clock says 1970.
  await page.clock.install();
  await openTrip(page, { on, trip: WEEKEND });
  const { trip, tripMap } = on(page);
  const night = trip.locators.nights.nth(1);
  const { name } = WEEKEND.stays[1];
  await expect(night).toContainText(name);
  await trip.dayHead(2).click();
  await tripMap.do.drag(tripMap.locators.hotels.nth(1), { right: 80, below: -60 });
  await expect.poll(() => asked.length).toBe(1);
  // Later than changes that follow each other are taken back together.
  await page.clock.fastForward(5000);
  open();
  await expect(night).toContainText('Weiler');
  await trip.do.undo();
  await expect(night).toContainText(name);
  await expect(trip.locators.buttons.undo).toBeDisabled();
  expect(asked).toHaveLength(1);
});

staticTest('the road for another night does not come instead', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const { open, opened } = gate();
  const held = page.waitForRequest((request) => request.url().endsWith('/routes'));
  await page.route(DAY_ROUTES, async (route) => {
    if (dayIdOf(route) === dayOf(WEEKEND, 1).id) await opened;
    await route.fallback();
  });
  const { moveNight } = on(page);
  const { buttons, pushValue } = moveNight.locators;
  await moveNight.do.open(1);
  await buttons.push.click();
  await held;
  await moveNight.do.close();
  await moveNight.do.open(2);
  await buttons.push.click();
  await expect(pushValue).toContainText('Day 2');
  const answered = page.waitForResponse(
    (response) =>
      (response.request().postDataJSON() as { dayId?: string } | null)?.dayId ===
      dayOf(WEEKEND, 1).id,
  );
  open();
  await (await answered).finished();
  await expect(pushValue).toContainText('day 3');
});

staticTest('another start ends what was begun with the last one', async ({ on, page }) => {
  await page.route(PLACE_LOOKUPS, async () => {});
  await page.goto('/');
  await on(page).tabs.do.showPlanned();
  const { map, tripImport } = on(page);
  const { buttons, chosenStart, status } = tripImport.locators;
  await tripImport.do.open();
  await map().click({ position: { x: 200, y: 200 } });
  await expect(chosenStart).toBeVisible();
  await map().click({ position: { x: 300, y: 300 } });
  await expect(status).toHaveText(english['trip.creating']);
  await buttons.changeStart.dispatchEvent('click');
  await expect(status).toBeEmpty({ timeout: 10_000 });
});

staticTest.describe('a trip that is full', () => {
  const [gateHotel] = WEEKEND.stays;
  const end = { kind: 'place' as const, name: 'Speyer', lat: 49.317, lon: 8.441 };
  const FULL: MockTrip = {
    ...WEEKEND,
    stays: [gateHotel],
    days: Array.from({ length: 42 }, (_, index) => ({
      ...dayOf(WEEKEND, 1),
      id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      stops: [],
      end: index === 41 ? end : { kind: 'stay' as const, stayId: gateHotel.id },
    })),
  };
  staticTest.use({ mockAccount: accountWith(FULL) });

  staticTest('stays as it is when a day more is refused', async ({ collectionApi, on, page }) => {
    await page.goto('/');
    await on(page).tabs.do.showPlanned();
    await on(page).trips.do.open(FULL.name);
    const { main, trip } = on(page);
    await trip.do.addDay();
    await expect(main.locators.alerts).toHaveCount(1);
    await expect(trip.locators.buttons.undo).toBeDisabled();
    await trip.do.close();
    expect(storedTrip(collectionApi, FULL).stays).toHaveLength(1);
  });
});
