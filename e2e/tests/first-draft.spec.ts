import type { Page } from '@playwright/test';
import { expect, json, ROUTE_ANSWER, staticTest } from '../fixtures/api-mocks';
import { english, message } from '../fixtures/collection-journeys';
import {
  gate,
  type Lookup,
  type On,
  PLACES_URL,
  PLAN_URL,
  sentLookups,
  sentWishes,
} from '../fixtures/planner-journeys';
import { takesEveryTap } from '../geometry';

// "Suggest a route" in a new trip: one route, cut into days, on the map before anything is saved.

const PLACES: Record<string, [number, number]> = {
  Frankfurt: [50.1, 8.7],
  Gérardmer: [48.1, 6.9],
  Colmar: [48.1, 7.4],
  Reykjavik: [64.1, -21.9],
};

/** To the Vosges and back: 600 km in 12 hours, always as fast. */
const ROUND_TRIP = {
  ...ROUTE_ANSWER,
  points: [
    PLACES.Frankfurt,
    [49.1, 7.8],
    PLACES.Gérardmer,
    PLACES.Colmar,
    [49.1, 8.4],
    PLACES.Frankfurt,
  ],
  distanceKm: 600,
  durationSeconds: 43200,
  pace: [
    [0, 0],
    [600, 43200],
  ],
};

const found = (name: string, [lat, lon]: [number, number]) => ({
  body: { places: [{ name, detail: 'Somewhere', lat, lon }] },
});
const isTown = ({ text }: Lookup) => text === undefined;

/** Finds the places above, and a town with a number for each night. */
async function mockTowns(page: Page) {
  const towns = gate();
  let count = 0;
  await page.route(PLACES_URL, async (route) => {
    const { text, at } = route.request().postDataJSON() as Lookup;
    if (text) return json(route, found(text, PLACES[text]));
    await towns.opened;
    return json(route, found(`Town ${(count += 1)}`, [at!.lat, at!.lon]));
  });
  return towns;
}

async function openDraft(page: Page, on: On) {
  await page.goto('/');
  await on(page).tripImport.do.open();
  await on(page).firstDraft.do.open();
}

async function fillRoundTrip(page: Page, on: On) {
  const { do: draft, locators } = on(page).firstDraft;
  await draft.pick('start', 'Frankfurt');
  await locators.roundTrip.check();
  await draft.pick('wishes', 'Gérardmer');
  await locators.addPlace.click();
  await draft.pick('wishes', 'Colmar');
}

staticTest.use({ mockAccount: { tours: [], trips: [] } });

staticTest.describe('with a finger', () => {
  staticTest.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  staticTest('a button that was tapped keeps its shade', async ({ on, page }) => {
    await openDraft(page, on);
    const { useLocation } = on(page).firstDraft.locators;
    const shade = () => useLocation.evaluate((button) => getComputedStyle(button).backgroundColor);
    const before = await shade();

    // What a tap leaves behind, without what the button does.
    await useLocation.hover();

    expect(await useLocation.evaluate((button) => button.matches(':hover'))).toBe(true);
    // Past the fading from one shade to the other.
    await useLocation.evaluate((button) =>
      Promise.all(button.getAnimations().map(({ finished }) => finished)),
    );
    expect(await shade()).toBe(before);
  });
});

staticTest('draws a round trip, and makes a trip of it', async ({ on, page, collectionApi }) => {
  const wishes = sentWishes(page);
  const lookups = sentLookups(page);
  await page.route(PLAN_URL, (route) => json(route, { body: ROUND_TRIP }));
  const towns = await mockTowns(page);
  const { result, show } = on(page).firstDraft.locators;
  await openDraft(page, on);
  await fillRoundTrip(page, on);

  await show.click();

  // 12 hours at 5 hours a day.
  await expect(result.summary).toHaveText(/^3 days, 600 km/);
  await expect(result.days).toHaveCount(3);
  await expect(result.towns).toHaveText(english['draft.naming']);
  await expect(on(page).map.locators.discs).toHaveText(['1', '2', '3']);
  towns.open();
  await expect(result.days).toContainText([
    message('draft.dayNear', { number: 1, place: 'Town 1' }),
    message('draft.dayNear', { number: 2, place: 'Town 2' }),
    message('draft.dayTo', { number: 3, place: 'Frankfurt' }),
  ]);
  await expect(result.towns).toBeEmpty();
  expect(wishes).toEqual([
    {
      stops: ['Frankfurt', 'Gérardmer', 'Colmar'].map((name) => {
        const [lat, lon] = PLACES[name];
        return { lat, lon };
      }),
      motorwayKm: 20,
      curvy: false,
      roundTrip: true,
    },
  ]);
  expect(lookups.filter(isTown)).toHaveLength(2);
  expect(collectionApi.storedTrips()).toEqual([]);

  await result.days.nth(1).click();
  await expect(result.days.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await result.create.click();

  await expect(on(page).trip()).toBeVisible();
  const [trip] = collectionApi.storedTrips();
  expect(trip.days).toHaveLength(3);
  expect(trip.stays.map(({ name }: { name: string }) => name)).toEqual(['Town 1', 'Town 2']);
});

staticTest.describe('what cannot be drafted', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/Failed to load resource/] } });

  staticTest('says why, and leads to what can be changed', async ({ on, page }) => {
    const wishes = sentWishes(page);
    const answers = [
      { status: 503, body: { error: 'errors.routingUnavailable' } },
      { status: 400, body: { error: 'errors.noRoute' } },
      { body: { ...ROUND_TRIP, durationSeconds: 43200 * 8 } },
    ];
    await page.route(PLAN_URL, (route) => json(route, answers[wishes.length - 1]));
    await mockTowns(page);
    const { do: draft, locators } = on(page).firstDraft;
    const { problem, solve, show, search, hours } = locators;
    await openDraft(page, on);

    await show.click();
    await expect(problem).toHaveText(english['trip.whereStart']);
    await solve.click();
    await expect(search.start).toBeFocused();

    await draft.pick('start', 'Frankfurt');
    await draft.pick('end', 'Reykjavik');
    await expect(problem).toBeHidden();
    await show.click();
    await expect(problem).toHaveText(/too far/);
    expect(wishes).toEqual([]);

    await draft.remove('Reykjavik');
    await draft.pick('end', 'Colmar');
    await show.click();
    await expect(problem).toHaveText(english['errors.routingUnavailable']);
    await expect(solve).toBeHidden();
    await show.click();
    await expect(problem).toHaveText(english['draft.noRoad']);
    await show.click();
    await expect(problem).toHaveText(message('draft.tooLong', { count: 20, most: 14 }));
    await solve.click();
    await expect(hours).toBeFocused();
    expect(wishes).toHaveLength(3);
  });

  staticTest('goes on without the towns, and divides anew', async ({ on, page, collectionApi }) => {
    const wishes = sentWishes(page);
    await page.route(PLAN_URL, (route) => json(route, { body: ROUND_TRIP }));
    await mockTowns(page);
    const { do: draft, locators } = on(page).firstDraft;
    const { result, show, start, wishes: chosen } = locators;
    await openDraft(page, on);
    await fillRoundTrip(page, on);
    await page.route(PLACES_URL, (route) =>
      json(route, { status: 503, body: { error: 'errors.placesUnavailable' } }),
    );

    await show.click();

    await expect(result.towns).toHaveText(english['draft.namesMissing']);
    await expect(result.days).toContainText([
      /to near \d+\.\d+ \/ \d+\.\d+/,
      /to near/,
      /Frankfurt/,
    ]);

    await result.change.click();
    await expect(show).toBeFocused();
    await expect(start).toContainText('Frankfurt');
    await expect(chosen).toHaveCount(2);
    await draft.divideBy({ days: 2 });
    await show.click();
    await expect(result.days).toHaveCount(2);
    expect(wishes).toHaveLength(1);

    // Back to the details, then to the questions of the trip.
    await page.keyboard.press('Escape');
    await expect(show).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(locators.entry).toBeVisible();
    expect(collectionApi.storedTrips()).toEqual([]);
  });
});

staticTest.describe('on a narrow phone, in the dark', () => {
  staticTest.use({
    viewport: { width: 320, height: 640 },
    colorScheme: 'dark',
    hasTouch: true,
    isMobile: true,
  });

  staticTest('fits, and says beneath the button what is missing', async ({ on, page }) => {
    await page.route(PLAN_URL, (route) => json(route, { body: ROUND_TRIP }));
    (await mockTowns(page)).open();
    const { problem, solve, show, result } = on(page).firstDraft.locators;
    const fits = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    await openDraft(page, on);

    await show.click();
    await expect(problem).toBeInViewport({ ratio: 1 });
    await expect(solve).toBeInViewport({ ratio: 1 });
    expect(await takesEveryTap(solve)).toBe(true);
    await fillRoundTrip(page, on);
    expect(await fits()).toBe(true);
    // No row lies partly below the button then.
    await on(page)
      .firstDraft()
      .evaluate((draft) => draft.scrollIntoView({ block: 'end' }));
    await on(page).a11y.check('first draft, the details');

    await show.click();
    await result.days.first().click();
    await expect(result.towns).toBeEmpty();
    expect(await fits()).toBe(true);
    await on(page).a11y.check('first draft, the days');
  });
});
