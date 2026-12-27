import type { Page, Route } from '@playwright/test';
import { nearbyAnswer } from '../fixtures/api-responses';
import { expect, json, staticTest } from '../fixtures/api-mocks';
import { english } from '../fixtures/collection-journeys';
import { gate } from '../fixtures/planner-journeys';
import { accountWith, dayOf, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { OVER_A_LAKE, PREPARED, WEEKEND } from '../fixtures/trips';

// How far the tank lasts, and places near a spot of a day. The mock answers with two of a kind: the
// farther one first, and the nearer without a name.

const LOOKUP = '**/api/v1/places/lookup';
const STATION = 'Station at the Bridge';
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true };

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
