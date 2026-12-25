import type { Route } from '@playwright/test';
import { expect, json, staticTest } from '../fixtures/api-mocks';
import { account, english, message, openAlps } from '../fixtures/collection-journeys';
import {
  accountWith,
  dayOf,
  openTrip,
  saveTripElsewhere,
  storedTrip,
} from '../fixtures/trip-journeys';
import { FOUR_WEEKS, OVER, TWELVE_DAYS, WEEKEND } from '../fixtures/trips';

// The groups of trips, and the frame of an open one: address, Back, dates, Undo, saving, delete.

const ALL_TRIPS = accountWith(WEEKEND, TWELVE_DAYS, FOUR_WEEKS, OVER);
const PHONE = { width: 390, height: 844 };

staticTest.describe('trips in the lists', () => {
  staticTest.use({ mockAccount: { ...account(), ...ALL_TRIPS, tours: account().tours } });

  staticTest('are above the plans, those that are over above the rides', async ({ on, page }) => {
    await page.goto('/');
    const { collections, tabs, trips } = on(page);
    await expect(trips.locators.past).toContainText(OVER.name);
    // A trip is no collection.
    await expect(collections.locators.rows).toHaveCount(1);

    await tabs.do.showPlanned();
    await expect(trips.locators.rows).toHaveText([
      new RegExp(`${WEEKEND.name}.*2\\s*–\\s*4 Jun 2090 · 3 days`),
      new RegExp(`${TWELVE_DAYS.name}.*12 days`),
      new RegExp(`${FOUR_WEEKS.name}.*12 Jun\\s*–\\s*9 Jul 2090 · 28 days`),
    ]);
    // Not before a trip can be made.
    await expect(trips.locators.buttons.add).toBeHidden();
  });

  staticTest('do not mix with a collection that is opened after one', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    await on(page).trip.do.close();
    await on(page).tabs.do.showDone();
    await openAlps(page, on);
    await expect(on(page).trip()).toBeHidden();
  });
});

staticTest('without a trip there is no group', async ({ on, page }) => {
  await page.goto('/');
  await on(page).tabs.do.showPlanned();
  await expect(on(page).trips()).toBeHidden();
  await expect(on(page).trips.locators.past).toBeHidden();
});

staticTest.describe('an open trip', () => {
  staticTest.use({
    mockAccount: ALL_TRIPS,
    // The browser's own word on a save that another device was faster than.
    allowedConsoleErrors: { matching: [/status of 409/] },
  });

  staticTest('shows its name, dates, sums and days, and Back leaves it', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { map, trip, trips } = on(page);
    const { locators } = trip;
    await expect(locators.title).toHaveText(WEEKEND.name);
    await expect(locators.title).toBeFocused();
    await expect(locators.buttons.date).toHaveText(/2\s*–\s*4 Jun 2090/);
    await expect(locators.figures).toContainText('3 days');
    await expect(locators.figures).not.toContainText('about');
    await expect(locators.nights).toHaveCount(2);
    await expect(map()).toHaveAttribute('data-lines', '3');
    await expect(page).toHaveURL(new RegExp(`#/collection/${WEEKEND.id}$`));
    await on(page).a11y.check('an open trip');

    await page.goBack();
    await expect(trip()).toBeHidden();
    await expect(trips.row(WEEKEND.name)).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
  });

  staticTest('selects a day in the list and in the address', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { map, trip } = on(page);
    await trip.dayHead(2).click();
    await expect(trip.dayHead(2)).toHaveAttribute('aria-expanded', 'true');
    await expect(map()).toHaveAttribute('data-selected-line', dayOf(WEEKEND, 2).id);
    await expect(page).toHaveURL(new RegExp(`/day/${dayOf(WEEKEND, 2).id}$`));

    await page.reload();
    await expect(trip.dayHead(2)).toHaveAttribute('aria-expanded', 'true');
    await expect(trip.dayHead(1)).toHaveAttribute('aria-expanded', 'false');
    await trip.dayHead(2).click();
    await expect(page).toHaveURL(new RegExp(`#/collection/${WEEKEND.id}$`));
  });

  staticTest(
    'calculates what is missing one after the other',
    async ({ collectionApi, on, page }) => {
      collectionApi.forgetRoutes();
      const asked: string[] = [];
      await page.route('**/api/v1/collections/*/routes', (route) => {
        asked.push((route.request().postDataJSON() as { dayId: string }).dayId);
        return route.fallback();
      });
      await openTrip(page, { on, trip: FOUR_WEEKS });
      const { figures } = on(page).trip.locators;
      await expect(figures).toContainText('about');
      await expect(figures).not.toContainText('about', { timeout: 15_000 });
      expect(new Set(asked).size).toBe(asked.length);
    },
  );

  staticTest('moves its dates, and takes that back', async ({ collectionApi, on, page }) => {
    const startDate = () => storedTrip(collectionApi, TWELVE_DAYS).startDate;
    await openTrip(page, { on, trip: TWELVE_DAYS });
    const { trip } = on(page);
    const { buttons, status } = trip.locators;
    await expect(buttons.date).toHaveText(english['trip.setDate']);
    await expect(buttons.undo).toBeDisabled();

    await trip.do.setDate('2090-06-01');
    await buttons.later.click();
    await expect(buttons.date).toHaveText(/2\s*–\s*13 Jun 2090/);
    await expect.poll(startDate).toBe('2090-06-02');

    await buttons.undo.click();
    await expect(buttons.date).toHaveText(/1\s*–\s*12 Jun 2090/);
    await expect(status).toHaveText(message('trip.undone', { change: english['trip.did.date'] }));
    await page.keyboard.press('Control+z');
    await expect(buttons.date).toHaveText(english['trip.setDate']);
    await expect(buttons.undo).toBeDisabled();
    await expect.poll(startDate).toBeUndefined();

    await trip.do.setDate('2090-06-01');
    await trip.do.clearDate();
    await expect(buttons.earlier).toBeHidden();
  });

  staticTest('merges what another device has changed', async ({ collectionApi, on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    saveTripElsewhere(collectionApi, { trip: WEEKEND, change: { description: 'From the phone' } });
    const { trip } = on(page);
    await trip.do.rename('Crest weekend');
    await expect(trip.locators.saveStatus).toHaveText(english['collection.alsoChanged']);
    await expect(trip.locators.description).toHaveText('From the phone');
    expect(storedTrip(collectionApi, WEEKEND)).toMatchObject({
      name: 'Crest weekend',
      description: 'From the phone',
    });
  });

  staticTest('is deleted once Undo has passed', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { main, trip, trips } = on(page);
    await trip.do.delete();
    await expect(trip()).toBeHidden();
    await expect(trips.row(WEEKEND.name)).toHaveCount(0);
    await main.do.undo();
    await expect(trips.row(WEEKEND.name)).toBeFocused();
  });
});

staticTest.describe('a trip that does not load', () => {
  staticTest.use({
    mockAccount: ALL_TRIPS,
    allowedConsoleErrors: { matching: [/status of 500/] },
  });

  staticTest('says so and is read again on request', async ({ on, page }) => {
    const refuse = (route: Route) =>
      json(route, { status: 500, body: { error: 'errors.unexpected' } });
    await page.route('**/api/v1/collections/*', refuse);
    await page.goto(`/#/collection/${WEEKEND.id}`);
    const { trip } = on(page);
    await expect(trip.locators.loadError).toBeVisible();
    await expect(trip.locators.title).toHaveText(WEEKEND.name);

    await page.unroute('**/api/v1/collections/*', refuse);
    await trip.locators.buttons.retry.click();
    await expect(trip.locators.days).toHaveCount(3);
  });

  staticTest('opens from a link even without the list', async ({ on, page }) => {
    await page.route('**/api/v1/collections', (route) =>
      json(route, { status: 500, body: { error: 'errors.unexpected' } }),
    );
    await page.goto(`/#/collection/${WEEKEND.id}`);
    await expect(on(page).trip.locators.days).toHaveCount(3);
    await on(page).trip.do.close();
    await on(page).tabs.do.showPlanned();
    await expect(on(page).trips.locators.loadError).toBeVisible();
  });
});

staticTest.describe('on a phone', () => {
  staticTest.use({ mockAccount: ALL_TRIPS, viewport: PHONE, hasTouch: true });

  staticTest('has the map above its days', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    await expect(on(page).map()).toBeVisible();
    await expect(on(page).trip.dayHead(1)).toBeVisible();
    await on(page).a11y.check('an open trip on a phone');
  });
});
