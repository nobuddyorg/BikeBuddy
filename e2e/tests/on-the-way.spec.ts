import type { Page, Route } from '@playwright/test';
import { nearbyAnswer } from '../fixtures/api-responses';
import { expect, json, staticTest } from '../fixtures/api-mocks';
import type { MockTrip } from '../fixtures/collection-api';
import { english } from '../fixtures/collection-journeys';
import { gate } from '../fixtures/planner-journeys';
import { accountWith, dayOf, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { OVER_A_LAKE, PREPARED, WEEKEND } from '../fixtures/trips';

// How far the tank lasts, and places near a spot of a day. The mock answers with two of a kind: the
// farther one first, and the nearer without a name.

const LOOKUP = '**/api/v1/places/lookup';
const STATION = 'Station at the Bridge';
const CAMP_SITE = 'Camping Meadow';
const HOTEL = 'Hotel at the Mill';
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true };

/** The hotel after a day. */
const endOf = (trip: MockTrip, day: number) =>
  trip.stays.find(({ id }) => id === dayOf(trip, day).end.stayId);

/** The questions about places near a spot, each as it was sent. */
function nearbyAsked(page: Page) {
  const asked: { kind: string; at: { lat: number; lon: number } }[] = [];
  page.on('request', (request) => {
    if (!request.url().endsWith('/places/lookup')) return;
    const body = request.postDataJSON() as (typeof asked)[number];
    if (body.kind) asked.push(body);
  });
  return asked;
}

staticTest.use({ mockAccount: accountWith(PREPARED, WEEKEND, OVER_A_LAKE) });

staticTest(
  'where the tank would run dry is said, and one tap finds a station that settles it',
  async ({ collectionApi, on, page }) => {
    const asked = nearbyAsked(page);
    await openTrip(page, { on, trip: WEEKEND });
    const { a11y, onTheWay, trip } = on(page);
    const { fuelEnd, fuelPin, hills, findFuel, places } = onTheWay.locators;
    const day = on(page).tripDay(1);
    const fuelHint = trip.locators.hints.filter({ hasText: 'range ends' });
    await day.do.toggle();
    await expect(fuelEnd).toHaveCount(0);

    await onTheWay.do.setRange(120);
    await expect(fuelEnd).toContainText('Range ends at 102 km (15% reserve)');
    await expect(hills).toBeVisible();
    await expect(fuelPin).toBeVisible();
    await expect(fuelHint).toHaveCount(1);
    await a11y.check('a day the tank does not last for');
    expect(asked).toEqual([]);

    await findFuel.click();
    await expect(onTheWay.locators.kmValue).toHaveText('After 94 km');
    await expect(places).toHaveCount(2);
    await expect(places.first()).toContainText(english['nearby.fuel']);
    expect(asked).toHaveLength(1);
    await onTheWay.do.add(STATION);
    await expect(onTheWay()).toBeHidden();
    await expect(day.stop(STATION)).toContainText(english['trip.filledUp']);
    await expect
      .poll(() => dayOf(storedTrip(collectionApi, WEEKEND), 1).stops)
      .toContainEqual(expect.objectContaining({ name: STATION, filledUp: true }));

    // Without filling up there, the tank ends where it did.
    await day.do.chooseForStop(STATION, 'filled-up');
    await expect(fuelEnd).toContainText('Range ends at 102 km');
    await trip.locators.buttons.undo.click();
    await expect(day.stop(STATION)).toContainText(english['trip.filledUp']);
    await trip.locators.buttons.undo.click();
    await expect(day.stop(STATION)).toHaveCount(0);
    await expect(fuelEnd).not.toContainText(english['fuel.countsFerry']);

    await openTrip(page, { on, trip: OVER_A_LAKE });
    await onTheWay.do.setRange(120);
    await day.do.toggle();
    await expect(fuelEnd).toContainText(english['fuel.countsFerry']);
  },
);

staticTest(
  'a camp site becomes where the day ends, in place of the hotel before',
  async ({ collectionApi, on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { onTheWay, trip } = on(page);
    const { places, sleepButtons } = onTheWay.locators;
    const nights = trip.locators.nights;
    const hotel = await nights.first().innerText();
    await on(page).tripDay(1).do.choose('nearby');
    // Behind the last stop.
    await onTheWay.do.lookAt('End');
    await onTheWay.do.search(english['nearby.campSite']);
    await expect(places).toHaveCount(2);
    await expect(sleepButtons).toHaveCount(2);
    await onTheWay.do.sleepAt(CAMP_SITE);

    await expect(onTheWay()).toBeHidden();
    await expect(nights.first()).toContainText(CAMP_SITE);
    await expect(trip.locators.days).toHaveCount(3);
    await expect
      .poll(() => endOf(storedTrip(collectionApi, WEEKEND), 1))
      .toMatchObject({ name: CAMP_SITE, status: 'idea', phone: expect.any(String) });
    expect(dayOf(storedTrip(collectionApi, WEEKEND), 1).stops).toHaveLength(1);

    await trip.locators.buttons.undo.click();
    await expect(nights.first()).toHaveText(hotel, { useInnerText: true });
  },
);

staticTest(
  'a hotel before the stops of a day ends it there, and the stops go to a new day',
  async ({ collectionApi, on, page }) => {
    const asked: unknown[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/places/lookup')) asked.push(request.postDataJSON());
    });
    await openTrip(page, { on, trip: WEEKEND });
    const { a11y, main, onTheWay, trip } = on(page);
    const { places } = onTheWay.locators;
    await on(page).tripDay(2).do.choose('nearby');
    await onTheWay.do.lookAt('Home');
    await onTheWay.do.search(english['nearby.hotel']);
    await expect(places).toHaveCount(3);
    await expect(onTheWay.place(HOTEL)).toContainText('Mill Lane 3, Valley');
    expect(asked).toEqual([{ stays: true, at: expect.any(Object), language: 'en' }]);
    await a11y.check('hotels on the way');
    await onTheWay.do.sleepAt(HOTEL);

    await expect(onTheWay()).toBeHidden();
    await expect(trip.locators.days).toHaveCount(4);
    await expect(main.locators.toasts).toContainText(
      `Day 2 now ends here: ${HOTEL}. What came after it is on day 3.`,
    );
    await expect
      .poll(() => endOf(storedTrip(collectionApi, WEEKEND), 2))
      .toMatchObject({ name: HOTEL, address: 'Mill Lane 3, Valley', checkInFromMinute: 900 });
    const stored = storedTrip(collectionApi, WEEKEND);
    expect([2, 3].map((day) => dayOf(stored, day).stops.length)).toEqual([0, 2]);
    expect(endOf(stored, 3)).toMatchObject({ name: 'Hotel on the Canal' });

    await main.locators.toastActions.click();
    await expect(trip.locators.days).toHaveCount(3);
  },
);

staticTest('a sight on the way is a stop, not a place to sleep', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const { onTheWay } = on(page);
  const day = on(page).tripDay(2);
  await day.do.toggle();
  await day.do.choose('nearby');
  await onTheWay.do.search(english['nearby.sight']);
  await expect(onTheWay.locators.places).toHaveCount(2);
  await expect(onTheWay.locators.sleepButtons).toHaveCount(0);
  await onTheWay.do.add('Castle on the Rock');
  await expect(day.stop('Castle on the Rock')).toBeVisible();
});

staticTest.describe('with a finger', () => {
  staticTest.use(PHONE);

  staticTest(
    'places near a spot of the line are plain text and safe links, whoever wrote them',
    async ({ on, page }) => {
      const asked = nearbyAsked(page);
      const hostile = '<img src=x onerror=alert(1)> \u202Ecafé';
      await page.route(LOOKUP, async (route) => {
        const { kind, at } = route.request().postDataJSON() as (typeof asked)[number];
        if (!kind) return route.fallback();
        const place = { kind: 'food' as const, lat: at.lat, lon: at.lon };
        return json(route, {
          body: nearbyAnswer(
            [
              { ...place, name: hostile, website: 'javascript:alert(1)', phone: 'x' },
              { ...place, name: 'Honest', lat: at.lat + 0.01, website: 'https://honest.example/a' },
            ],
            { isCut: true },
          ),
        });
      });
      await openTrip(page, { on, trip: PREPARED });
      const { a11y, onTheWay, tripMap } = on(page);
      const day = on(page).tripDay(1);
      await day.do.toggle();
      await tripMap.do.touchDay(1);
      await tripMap.locators.entries.nearby.tap();
      await expect(onTheWay.locators.title).toHaveText(english['trip.nearby']);
      await expect(onTheWay.locators.where).toContainText('Where on day 1?');
      expect(asked).toEqual([]);

      await onTheWay.do.search(english['nearby.food']);
      const { places, status } = onTheWay.locators;
      await expect(status).toContainText('2 places found. There are more here.');
      await expect(places.first()).toContainText('<img src=x onerror=alert(1)> café');
      await expect(places.first().getByRole('link')).toHaveCount(0);
      await expect(places.locator('img')).toHaveCount(0);
      const link = onTheWay.place('Honest').getByRole('link');
      await expect(link).toHaveText('honest.example');
      await expect(link).toHaveAttribute('rel', /noopener noreferrer/);
      expect(asked.map(({ kind }) => kind)).toEqual(['food']);
      await a11y.check('places on the way');

      await onTheWay.do.add('Honest');
      await expect(day.stop('Honest')).toBeVisible();
      await expect(day.stop('Honest')).not.toContainText(english['trip.filledUp']);
    },
  );
});

staticTest.describe('what cannot be had', () => {
  staticTest.use({
    allowedConsoleErrors: { matching: [/ERR_FAILED/, /Failed to fetch/, /status of 503/] },
  });

  staticTest('is said as what it is', async ({ on, page }) => {
    const answers: ((route: Route) => Promise<void>)[] = [];
    await page.route(LOOKUP, (route) => answers.shift()?.(route) ?? route.fallback());
    await openTrip(page, { on, trip: PREPARED });
    const { onTheWay } = on(page);
    const { km, places, search, status } = onTheWay.locators;
    await on(page).tripDay(1).do.choose('nearby');

    const { open, opened } = gate();
    answers.push(async (route) => {
      await opened;
      await route.fallback();
    });
    // "Searching" shows before the request leaves, and a wish given up by then is never sent.
    const sent = page.waitForRequest(LOOKUP);
    await onTheWay.do.search(english['nearby.fuel']);
    await expect(status).toHaveText(english['nearby.searching']);
    await sent;
    // Another wish: the answer to this one comes too late.
    await km.press('ArrowRight');
    await expect(status).toHaveText('');
    const late = page.waitForResponse(LOOKUP);
    open();
    await late;
    await expect(places).toHaveCount(0);

    answers.push((route) =>
      json(route, { status: 503, body: { error: 'errors.placesUnavailable' } }),
    );
    await search.click();
    await expect(status).toHaveText(english['nearby.unavailable']);
    answers.push((route) => json(route, { body: nearbyAnswer([]) }));
    await search.click();
    await expect(status).toHaveText(english['nearby.none']);
    answers.push((route) => {
      const { at } = route.request().postDataJSON() as { at: { lat: number; lon: number } };
      const besideTheRoad = {
        kind: 'pass' as const,
        name: 'Aside',
        lat: at.lat,
        lon: at.lon + 0.1,
      };
      return json(route, { body: nearbyAnswer([besideTheRoad]) });
    });
    await onTheWay.do.search(english['nearby.pass']);
    await expect(status).toHaveText(english['nearby.noPass']);

    answers.push((route) => route.abort());
    await search.click();
    await expect(status).toHaveText(english['errors.network']);
  });
});
