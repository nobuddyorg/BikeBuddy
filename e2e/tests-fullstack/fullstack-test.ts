import type { Page } from '@playwright/test';
import { json, mockAlternatives, mockPlaces, mockReach, ROUTE_ANSWER } from '../fixtures/api-mocks';
import { PLAN_URL } from '../fixtures/planner-journeys';
import { createRouteStore, type SentLine } from '../fixtures/trip-api';
import { buddyTest } from '../pages/buddy-test';
import { createSeeder, type Seeder } from './seed';
import { devUserTrips, resetDevUser } from './store';

/** The calculated road of a day of the stored trip; a line of the rider's own is up to the host. */
async function mockDayRoutes(page: Page) {
  const roads = createRouteStore([]);
  await page.route('**/api/v1/collections/*/routes', async (route) => {
    const wanted = route.request().postDataJSON() as { dayId: string } | SentLine;
    if ('lineId' in wanted) return route.fallback();
    const tripId = new URL(route.request().url()).pathname.split('/').at(-2);
    const trip = (await devUserTrips()).find(({ id }) => id === tripId);
    if (!trip) throw new Error('a route is asked for before its trip is stored');
    if (trip.days.some(({ id, lineId }) => id === wanted.dayId && lineId)) return route.fallback();
    return json(route, roads.answer(trip, wanted));
  });
}

// Every request runs as the one SKIP_AUTH user, so each test starts and ends without its data.
export const fullstackTest = buddyTest.extend<{ seed: Seeder; mockedPlannerServers: void }>({
  page: async ({ page }, use) => {
    await resetDevUser();
    await use(page);
    // Takes back what a mock still holds: a page that closes sends it on, and the host asks the real server.
    await page.goto('about:blank');
    // Closed first, so no request of the page lands after the cleanup.
    await page.close();
    await resetDevUser();
  },
  seed: async ({ request }, use) => {
    await use(createSeeder(request));
  },
  // The host would ask the public routing and geocoding servers; the integration suite covers both.
  mockedPlannerServers: [
    async ({ page }, use) => {
      await page.route(PLAN_URL, (route) => json(route, { body: ROUTE_ANSWER }));
      await mockPlaces(page);
      await mockAlternatives(page);
      await mockReach(page);
      await mockDayRoutes(page);
      await use();
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';

// A delete request waits out the Undo window (frontend/src/ui/undoableAction.js) first.
export const AFTER_UNDO_WINDOW = { timeout: 20_000 };
