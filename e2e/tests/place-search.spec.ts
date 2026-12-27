import type { Page, Route } from '@playwright/test';
import { expect, json, staticTest } from '../fixtures/api-mocks';
import {
  PLACES_RATE_LIMITED,
  PLACES_UNAVAILABLE,
  FOUND_CASTLE,
  FOUND_PLACES,
  FOUND_STREET,
  placesAnswer,
} from '../fixtures/api-responses';
import {
  DESTINATION,
  PLACES_URL,
  START,
  gate,
  messagesIn,
  openPlanner,
  sentLookups,
  sentWishes,
  type Lookup,
} from '../fixtures/planner-journeys';

const english = messagesIn('en');
const SEARCH_TEXT = 'Rüdesheim';
const COORDINATES = /^-?\d+\.\d{4} \/ -?\d+\.\d{4}$/;
// Beyond every delay of the planner, the 600 ms before it asks for a stop's name included.
const PAST_EVERY_DELAY_MS = 10_000;
// The API's Retry-After on a 503.
const PAST_OUTAGE_PAUSE_MS = 30_000;

const [RUEDESHEIM, RUEDESHEIM_AM_RHEIN] = FOUND_PLACES;

/** Names each position asked for by this street and a number that counts up, once `before` is over. */
async function nameStops(
  page: Page,
  { street, before = Promise.resolve() }: { street: string; before?: Promise<void> },
) {
  let named = 0;
  await page.route(PLACES_URL, async (route) => {
    const { at } = route.request().postDataJSON() as Lookup;
    if (!at) return route.fallback();
    named += 1;
    const name = `${street} ${named}`;
    await before;
    return json(route, { body: placesAnswer([{ name, detail: 'Bayern', ...at }]) });
  });
}

staticTest.describe('searching for a place', () => {
  staticTest('asks on Enter and never while typing', async ({ on, page }) => {
    await page.clock.install();
    const lookups = sentLookups(page);
    const { search } = on(page).planner.locators;
    await openPlanner(page, on);

    await search.input.pressSequentially(SEARCH_TEXT);
    await page.clock.runFor(PAST_EVERY_DELAY_MS);
    expect(lookups).toEqual([]);
    await search.input.press('Enter');

    await expect(search.places).toContainText([
      RUEDESHEIM.detail,
      `${RUEDESHEIM_AM_RHEIN.name}${RUEDESHEIM_AM_RHEIN.detail}`,
    ]);
    await expect(search.status).toHaveText('2 places found');
    expect(lookups).toEqual([
      {
        text: SEARCH_TEXT,
        near: { lat: expect.any(Number), lon: expect.any(Number) },
        language: 'en',
      },
    ]);
    await on(page).a11y.check('places found');
  });

  staticTest('makes the places picked the stops of a route', async ({ on, page }) => {
    const lookups = sentLookups(page);
    const wishes = sentWishes(page);
    const { locators } = on(page).planner;
    await openPlanner(page, on);

    await locators.search.input.fill(SEARCH_TEXT);
    await locators.search.submit.click();
    await on(page).planner.do.pickPlace(0);

    await expect(locators.stopPlaces).toHaveText([RUEDESHEIM.name]);
    await expect(locators.search.places).toHaveCount(0);
    await expect(locators.search.status).toBeEmpty();
    // Ready for the next stop.
    await expect(locators.search.input).toHaveValue('');
    await expect(locators.search.input).toBeFocused();
    await expect(locators.pins).toBeInViewport();

    await on(page).planner.do.searchPlace(SEARCH_TEXT);
    await on(page).planner.do.pickPlace(1);

    await expect(locators.stops).toContainText(['Start', 'Destination']);
    await expect(locators.stopPlaces).toHaveText([RUEDESHEIM.name, RUEDESHEIM_AM_RHEIN.name]);
    await expect(locators.result.root).toBeVisible();
    expect(wishes.at(-1)?.stops).toEqual(FOUND_PLACES.map(({ lat, lon }) => ({ lat, lon })));
    // A place that was found has its name: none is asked for.
    expect(lookups.map(({ text }) => text)).toEqual([SEARCH_TEXT, SEARCH_TEXT]);
    await on(page).a11y.check('named stops with a route');
  });

  staticTest('tells a castle from the streets named after it', async ({ on, page }) => {
    await page.route(PLACES_URL, async (route) => {
      const { text } = route.request().postDataJSON() as Lookup;
      if (!text) return route.fallback();
      return json(route, { body: placesAnswer([FOUND_CASTLE, FOUND_STREET]) });
    });
    const { locators } = on(page).planner;
    await openPlanner(page, on);

    await on(page).planner.do.searchPlace('koenigsbourg');

    await expect(locators.search.places).toHaveText([
      `${FOUND_CASTLE.name}Castle · ${FOUND_CASTLE.detail}`,
      `${FOUND_STREET.name}${FOUND_STREET.detail}`,
    ]);
    await expect(locators.search.places.first()).toHaveAccessibleName(
      /Hohkönigsburg.*Castle.*Château du Haut-Kœnigsbourg/,
    );
    await on(page).a11y.check('a castle found');
    await on(page).planner.do.pickPlace(0);

    // Kind and local name only help to choose.
    await expect(locators.stopPlaces).toHaveText([FOUND_CASTLE.name]);
  });

  staticTest('works with the keyboard alone', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openPlanner(page, on);
    await locators.search.input.focus();

    await page.keyboard.type(SEARCH_TEXT);
    await page.keyboard.press('Enter');
    await expect(locators.search.places).toHaveCount(2);
    await locators.search.submit.focus();
    await page.keyboard.press('Tab');
    await expect(locators.search.places.first()).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');

    await expect(locators.stopPlaces).toHaveText([RUEDESHEIM_AM_RHEIN.name]);
    await expect(locators.search.input).toBeFocused();
  });

  staticTest('a second Enter takes the first place, without asking again', async ({ on, page }) => {
    const lookups = sentLookups(page);
    const { search, stopPlaces } = on(page).planner.locators;
    await openPlanner(page, on);
    await on(page).planner.do.searchPlace(SEARCH_TEXT);
    await expect(search.places).toHaveCount(2);

    await search.input.press('Enter');

    await expect(stopPlaces).toHaveText([RUEDESHEIM.name]);
    await expect(search.places).toHaveCount(0);
    expect(lookups).toHaveLength(1);

    // The same words are a new search once the list is gone.
    await on(page).planner.do.searchPlace(SEARCH_TEXT);
    await expect(search.places).toHaveCount(2);
    await expect(stopPlaces).toHaveCount(1);
    expect(lookups).toHaveLength(2);
  });

  staticTest('the magnifier pressed again is a search again', async ({ on, page }) => {
    const lookups = sentLookups(page);
    const { search, stops } = on(page).planner.locators;
    await openPlanner(page, on);
    await search.input.fill(SEARCH_TEXT);
    await search.submit.click();
    await expect(search.places).toHaveCount(2);

    await search.submit.click();

    await expect.poll(() => lookups).toHaveLength(2);
    await expect(search.places).toHaveCount(2);
    await expect(stops).toHaveCount(0);
  });

  staticTest('the arrows lead from the field into the list and back', async ({ on, page }) => {
    const { search, stopPlaces } = on(page).planner.locators;
    await openPlanner(page, on);
    await search.input.press('ArrowDown');
    await expect(search.input).toBeFocused();
    await on(page).planner.do.searchPlace(SEARCH_TEXT);
    await expect(search.places).toHaveCount(2);

    await page.keyboard.press('ArrowDown');
    await expect(search.places.first()).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(search.input).toBeFocused();
    // At the end of the list there is nowhere to go.
    for (let press = 0; press < 3; press += 1) await page.keyboard.press('ArrowDown');
    await expect(search.places.last()).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(stopPlaces).toHaveText([RUEDESHEIM_AM_RHEIN.name]);
  });

  staticTest('says that it is searching', async ({ on, page }) => {
    const answer = gate();
    await page.route(PLACES_URL, async (route) => {
      await answer.opened;
      return route.fallback();
    });
    const { search } = on(page).planner.locators;
    await openPlanner(page, on);

    await on(page).planner.do.searchPlace(SEARCH_TEXT);

    await expect(search.status).toHaveText(english['planner.searching']);
    await expect(search.status).toBeVisible();
    answer.open();
    await expect(search.status).toHaveText('2 places found');
  });

  staticTest('takes a double click as one', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openPlanner(page, on);
    for (const index of [0, 1, 0]) {
      await on(page).planner.do.searchPlace(SEARCH_TEXT);
      await on(page).planner.do.pickPlace(index);
    }
    await on(page).planner.do.searchPlace(SEARCH_TEXT);

    await on(page).planner.do.doubleClickPlace(1);

    await expect(locators.stopPlaces).toHaveText([
      RUEDESHEIM.name,
      RUEDESHEIM_AM_RHEIN.name,
      RUEDESHEIM.name,
      RUEDESHEIM_AM_RHEIN.name,
    ]);
  });

  staticTest('says when nothing is found', async ({ on, page }) => {
    await page.route(PLACES_URL, (route) => json(route, { body: placesAnswer([]) }));
    const { search } = on(page).planner.locators;
    await openPlanner(page, on);

    await on(page).planner.do.searchPlace('Rüdeshiem');

    await expect(search.status).toHaveText(english['planner.searchNone']);
    await expect(search.places).toHaveCount(0);
    await expect(search.input).toHaveValue('Rüdeshiem');
    await on(page).a11y.check('no place found');
  });

  staticTest('needs two characters before it asks', async ({ on, page }) => {
    const lookups = sentLookups(page);
    const { search } = on(page).planner.locators;
    await openPlanner(page, on);

    await on(page).planner.do.searchPlace('R');

    await expect(search.status).toHaveText(english['errors.placeInvalid']);
    expect(lookups).toEqual([]);
  });

  staticTest('Escape empties it first and closes the planner second', async ({ on, page }) => {
    const { search } = on(page).planner.locators;
    await openPlanner(page, on);
    await on(page).planner.do.searchPlace(SEARCH_TEXT);
    await expect(search.places).toHaveCount(2);

    await page.keyboard.press('Escape');
    await expect(search.places).toHaveCount(0);
    await expect(search.input).toHaveValue('');
    await expect(on(page).planner()).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(on(page).planner()).toBeHidden();
  });

  staticTest('drops an answer the rider no longer waits for', async ({ on, page }) => {
    const firstAnswer = gate();
    await page.route(PLACES_URL, async (route) => {
      const { text } = route.request().postDataJSON() as Lookup;
      if (text !== 'Rüdes') return json(route, { body: placesAnswer([RUEDESHEIM_AM_RHEIN]) });
      await firstAnswer.opened;
      return json(route, { body: placesAnswer([RUEDESHEIM]) });
    });
    const { search } = on(page).planner.locators;
    await openPlanner(page, on);

    await on(page).planner.do.searchPlace('Rüdes');
    await on(page).planner.do.searchPlace('Rüdesheim am Rhein');
    await expect(search.places).toHaveCount(1);
    const lateResponse = page.waitForResponse(PLACES_URL);
    firstAnswer.open();
    await (await lateResponse).finished();

    // Picking takes longer than showing an answer that is here.
    await on(page).planner.do.pickPlace(0);
    await expect(on(page).planner.locators.stopPlaces).toHaveText([RUEDESHEIM_AM_RHEIN.name]);
    await expect(search.places).toHaveCount(0);
  });
});

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  staticTest('a search sent again takes no place unasked', async ({ on, page }) => {
    const lookups = sentLookups(page);
    const { search, stops } = on(page).planner.locators;
    await openPlanner(page, on);
    await search.input.fill(SEARCH_TEXT);
    const sendings = [
      () => search.submit.tap(),
      () => search.submit.tap(),
      () => search.input.press('Enter'),
    ];

    for (const [index, send] of sendings.entries()) {
      await send();
      await expect.poll(() => lookups).toHaveLength(index + 1);
      await expect(search.places).toHaveCount(2);
    }

    await expect(stops).toHaveCount(0);
  });
});

staticTest.describe('a search the API refuses', () => {
  staticTest.use({
    allowedConsoleErrors: { matching: [/status of (429|503) .*\/places\/lookup/] },
  });

  for (const { reason, status, body } of [
    { reason: 'an outage', status: 503, body: PLACES_UNAVAILABLE },
    { reason: 'too many searches', status: 429, body: PLACES_RATE_LIMITED },
  ]) {
    staticTest(`says so after ${reason} and can be sent again`, async ({ on, page }) => {
      const refuse = (route: Route) => json(route, { status, body });
      await page.route(PLACES_URL, refuse);
      const { search } = on(page).planner.locators;
      await openPlanner(page, on);

      await on(page).planner.do.searchPlace(SEARCH_TEXT);
      await expect(search.status).toHaveText(english[body.error]);
      await expect(search.places).toHaveCount(0);
      await on(page).a11y.check(`place search after ${reason}`);
      await page.unroute(PLACES_URL, refuse);

      await search.submit.click();

      await expect(search.places).toHaveCount(2);
    });
  }
});

staticTest.describe('a stop set on the map', () => {
  staticTest('shows its coordinates until its name arrives', async ({ on, page }) => {
    const answers = gate();
    const lookups = sentLookups(page);
    await nameStops(page, { street: 'Waldweg', before: answers.opened });
    const { locators } = on(page).planner;
    await openPlanner(page, on);

    await on(page).planner.do.tapMap(START);
    await expect.poll(() => lookups).toHaveLength(1);
    await expect(locators.stopPlaces).toHaveText([COORDINATES]);
    answers.open();
    await expect(locators.stopPlaces).toHaveText(['Waldweg 1']);

    await on(page).planner.do.tapMap(DESTINATION);
    await expect(locators.stopPlaces).toHaveText(['Waldweg 1', 'Waldweg 2']);
    // Only the position leaves the browser.
    expect(lookups[0]).toEqual({
      at: { lat: expect.any(Number), lon: expect.any(Number) },
      language: 'en',
    });
  });

  staticTest('dragged elsewhere, gets the name of the new place', async ({ on, page }) => {
    const answers = gate();
    await nameStops(page, { street: 'Waldweg' });
    const { locators } = on(page).planner;
    await openPlanner(page, on);
    await on(page).planner.do.tapMap(START);
    await expect(locators.stopPlaces).toHaveText(['Waldweg 1']);
    await nameStops(page, { street: 'Mainufer', before: answers.opened });

    await on(page).planner.do.dragPin({ index: 0, dx: 80, dy: 60 });

    await expect(locators.stopPlaces).toHaveText([COORDINATES]);
    answers.open();
    await expect(locators.stopPlaces).toHaveText(['Mainufer 1']);
  });

  staticTest.describe('refused for too many lookups', () => {
    staticTest.use({ allowedConsoleErrors: { matching: [/status of 429 .*\/places\/lookup/] } });

    staticTest('gets its name with the next change after a pause', async ({ on, page }) => {
      await page.clock.install();
      await page.route(PLACES_URL, (route) =>
        json(route, { status: 429, body: PLACES_RATE_LIMITED }),
      );
      const { locators } = on(page).planner;
      await openPlanner(page, on);
      await on(page).planner.do.tapMap(START);
      const refused = page.waitForResponse(PLACES_URL);
      await page.clock.runFor(PAST_EVERY_DELAY_MS);
      await (await refused).finished();
      await expect(locators.stopPlaces).toHaveText([COORDINATES]);

      await nameStops(page, { street: 'Waldweg' });
      await page.clock.runFor(PAST_OUTAGE_PAUSE_MS);
      await on(page).planner.do.tapMap(DESTINATION);
      await expect(locators.stopPlaces).toHaveCount(2);
      await page.clock.runFor(PAST_EVERY_DELAY_MS);

      await expect(locators.stopPlaces.first()).toHaveText(/^Waldweg/);
    });
  });

  staticTest.describe('while the place service is down', () => {
    staticTest.use({ allowedConsoleErrors: { matching: [/status of 503 .*\/places\/lookup/] } });

    staticTest('keeps its coordinates and plans the route all the same', async ({ on, page }) => {
      await page.clock.install();
      const lookups = sentLookups(page);
      await page.route(PLACES_URL, (route) =>
        json(route, { status: 503, body: PLACES_UNAVAILABLE }),
      );
      const { locators } = on(page).planner;
      await openPlanner(page, on);

      await on(page).planner.do.tapMap(START);
      const refused = page.waitForResponse(PLACES_URL);
      await page.clock.runFor(PAST_EVERY_DELAY_MS);
      await (await refused).finished();
      await on(page).planner.do.tapMap(DESTINATION);
      await expect(locators.result.root).toBeVisible();
      await page.clock.runFor(PAST_EVERY_DELAY_MS);

      await expect(locators.stopPlaces).toHaveText([COORDINATES, COORDINATES]);
      await expect(locators.search.status).toBeEmpty();
      await expect(on(page).main.locators.alerts).toHaveCount(0);
      // Each further request would count towards the API's failure alert.
      expect(lookups).toHaveLength(1);

      // It recovers: once the pause the API asked for is over, the next change asks again.
      await nameStops(page, { street: 'Waldweg' });
      await page.clock.runFor(PAST_OUTAGE_PAUSE_MS);
      expect(lookups).toHaveLength(1);
      await on(page).planner.do.moveStopUp(1);
      await page.clock.runFor(PAST_EVERY_DELAY_MS);
      await expect(locators.stopPlaces.first()).toHaveText(/^Waldweg/);
    });
  });
});
