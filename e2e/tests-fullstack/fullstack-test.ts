import { json, mockPlaces, PLANNED_ROUTE } from '../fixtures/api-mocks';
import { PLAN_URL } from '../fixtures/planner-journeys';
import { buddyTest } from '../pages/buddy-test';
import { createSeeder, type Seeder } from './seed';
import { resetDevUser } from './store';

// Every request runs as the one SKIP_AUTH user, so each test starts and ends without its data.
export const fullstackTest = buddyTest.extend<{ seed: Seeder; mockedPlannerServers: void }>({
  page: async ({ page }, use) => {
    await resetDevUser();
    await use(page);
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
      await page.route(PLAN_URL, (route) => json(route, { body: PLANNED_ROUTE }));
      await mockPlaces(page);
      await use();
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';

// A delete request waits out the Undo window (frontend/src/ui/undoableAction.js) first.
export const AFTER_UNDO_WINDOW = { timeout: 20_000 };
