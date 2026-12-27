import type { Page } from '@playwright/test';
import { expect, json, mockTour, staticTest } from '../fixtures/api-mocks';
import { ROUTE_ANSWER, ROUTE_NOT_FOUND } from '../fixtures/api-responses';
import { english, message } from '../fixtures/collection-journeys';
import { accountWith, dayOf, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { PREPARED } from '../fixtures/trips';

// Ideas for a day of a trip: a loop from the hotel, the roads the rider knows, and public holidays.

interface RouteWish {
  stops: { lat: number; lon: number; through?: true }[];
}

const HOUR = 3600;
const OUTAGE = { status: 503, body: { error: 'errors.routingUnavailable' } };
const PHONE = { width: 390, height: 844 };

/** A ride over the places that were asked for, never twice along one road. */
const rideOver = ({ stops }: RouteWish, route: { hours: number; hasFerry?: boolean }) => ({
  body: {
    ...ROUTE_ANSWER,
    points: stops.map(({ lat, lon }): [number, number] => [lat, lon]),
    distanceKm: 40 * route.hours,
    durationSeconds: route.hours * HOUR,
    hasFerry: route.hasFerry ?? false,
  },
});

/** Answers the routes of a search in turn, and keeps what was asked. */
async function answerRoutes(
  page: Page,
  answers: ((wish: RouteWish) => { status?: number; body: object })[],
) {
  const asked: RouteWish[] = [];
  await page.route('**/api/v1/routes/plan', (route) => {
    const wish = route.request().postDataJSON() as RouteWish;
    const answer = answers[asked.length];
    asked.push(wish);
    return json(route, answer(wish));
  });
  return asked;
}

staticTest.describe('a day of rest', () => {
  staticTest.use({
    mockAccount: accountWith(PREPARED),
    viewport: PHONE,
    allowedConsoleErrors: { matching: [/status of (400|503) .*routes\/plan/] },
  });

  staticTest('becomes a loop from the hotel', async ({ on, page, collectionApi }) => {
    const asked = await answerRoutes(page, [
      // Of two hours: over a ferry, no road, and far longer than wished.
      (wish) => rideOver(wish, { hours: 2, hasFerry: true }),
      () => ({ status: 400, body: ROUTE_NOT_FOUND }),
      (wish) => rideOver(wish, { hours: 4 }),
      // Of three hours: one that cannot be asked for now does not keep back the others.
      (wish) => rideOver(wish, { hours: 3 }),
      () => OUTAGE,
      (wish) => rideOver(wish, { hours: 2.75 }),
    ]);
    await openTrip(page, { on, trip: PREPARED });
    const { tripIdeas, tripDay } = on(page);
    const rest = tripDay(2);

    await rest.do.toggle();
    await rest.do.choose('suggest-loop');
    await expect(tripIdeas.locators.title).toHaveText(
      message('loop.title', { place: 'Hotel on the Canal' }),
    );
    expect(asked).toHaveLength(0);
    await tripIdeas.do.findLoops(2);
    await expect(tripIdeas.locators.status).toHaveText(message('loop.none', { hours: 3 }));

    await tripIdeas.do.findLoops(3);
    await expect(tripIdeas.locators.status).toHaveText('2 loops found');
    await expect(tripIdeas.loop(1)()).toContainText(english['loop.north']);
    await expect(tripIdeas.loop(1)()).toContainText('120 km, 3 hrs 0 mins');
    await expect(tripIdeas.loop(2)()).toContainText(english['loop.southWest']);
    await on(page).a11y.check('the loops from a hotel');

    // From the hotel over two places, which lie to either side of the direction, and back.
    const hotel = { lat: 48.0794, lon: 7.3585 };
    const { stops } = asked[3];
    expect([stops[0], stops[3]]).toEqual([hotel, hotel]);
    expect(stops.slice(1, 3).every(({ lat, through }) => lat > hotel.lat && through)).toBe(true);
    expect(stops[1].lon).toBeLessThan(hotel.lon);
    expect(stops[2].lon).toBeGreaterThan(hotel.lon);

    await tripIdeas.loop(1).take.click();
    await expect(tripIdeas()).toBeHidden();
    await expect(rest.locators.stops).toHaveCount(2);
    await expect(on(page).main.locators.toasts).toContainText(english['trip.did.loop']);
    await expect
      .poll(() => dayOf(storedTrip(collectionApi, PREPARED), 2))
      .toMatchObject({ stops: stops.slice(1, 3), motorwayKm: 0, curvy: false });
    await on(page).main.locators.toastActions.click();
    await expect.poll(() => dayOf(storedTrip(collectionApi, PREPARED), 2).stops).toEqual([]);
    expect(asked).toHaveLength(6);
  });

  staticTest('and the others say where shops may be closed', async ({ on, page }) => {
    // Before the trip, which would open on "Today" while it runs.
    await page.clock.setFixedTime('2027-03-01T08:00:00+01:00');
    await openTrip(page, { on, trip: PREPARED });
    const { trip, tripDay, tripIdeas } = on(page);
    const { holidays } = tripIdeas.locators;
    await tripDay(1).do.toggle();
    await expect(holidays).toHaveCount(0);

    // Good Friday, and Easter Monday.
    await trip.do.setDate('2027-03-26');
    await expect(holidays).toHaveText([
      message('holiday.country', { place: 'Germany' }),
      message('holiday.partly', { place: 'Château du Haut-Barr' }),
    ]);
    await on(page).a11y.check('a day that is a public holiday');
    await tripDay(2).do.toggle();
    await expect(tripDay(2).locators.head).toHaveAttribute('aria-expanded', 'true');
    await expect(holidays).toHaveCount(0);
    await tripDay(4).do.toggle();
    await expect(holidays).toHaveText([message('holiday.country', { place: 'France' })]);

    // The account has no ride whose road it could show.
    await tripIdeas.do.switchRiddenRoads();
    await expect(on(page).main.locators.toasts).toHaveText(english['ridden.noneNear']);
    await expect(tripIdeas.locators.riddenRoads).toHaveAttribute('aria-pressed', 'false');
  });
});

staticTest.describe('the roads the rider knows', () => {
  const ride = (number: number, lon: number) =>
    mockTour({
      id: `${number}1111111-1111-4111-8111-111111111111`,
      name: `Ride ${number}`,
      heatmapData: [
        [47.9, lon],
        [48.2, lon + 0.1],
        [48.4, lon],
      ],
    });
  staticTest.use({
    mockAccount: { ...accountWith(PREPARED), tours: [ride(1, 7.1), ride(2, 7.4)] },
    allowedConsoleErrors: { matching: [/500|GET \/api\/v1\/map answered/] },
  });

  staticTest('lie under the open trip while they are switched on', async ({ on, page }) => {
    let isDown = true;
    let askedCount = 0;
    let answerRides = () => {};
    const loopsAnswered = new Promise<void>((resolve) => {
      answerRides = resolve;
    });
    await page.route('**/api/v1/map', async (route) => {
      askedCount += 1;
      if (!isDown) await loopsAnswered;
      if (isDown) await json(route, { status: 500, body: {} });
      else await route.fallback();
    });
    await openTrip(page, { on, trip: PREPARED });
    const { tripIdeas, tripDay, main } = on(page);
    const { map, riddenRoads } = tripIdeas.locators;

    await tripIdeas.do.switchRiddenRoads();
    await expect(main.locators.alerts).toHaveText(english['map.loadErrorTitle']);
    await expect(riddenRoads).toHaveAttribute('aria-pressed', 'false');

    isDown = false;
    const askedBefore = askedCount;
    // Three loops along the second ride are found before the rides are there.
    const overTheRide = (wish: RouteWish) => {
      const ends = wish.stops.filter(({ through }) => !through);
      const known = [48.2, 48.4].map((lat, index) => ({ lat, lon: 7.5 - index / 10 }));
      return rideOver({ stops: [ends[0], ...known, ends[1]] }, { hours: 3 });
    };
    const asked = await answerRoutes(page, [overTheRide, overTheRide, overTheRide]);
    await tripDay(2).do.toggle();
    await tripDay(2).do.choose('suggest-loop');
    await tripIdeas.do.findLoops(3);
    await expect.poll(() => asked.length).toBe(3);
    answerRides();
    await expect(tripIdeas.loop(1)()).toContainText('you have ridden before');
    await tripIdeas.do.close();

    await tripIdeas.do.switchRiddenRoads();
    await expect(main.locators.toasts.last()).toHaveText(english['ridden.shown']);
    await expect(map).toHaveAttribute('data-ridden-roads', '2');
    await expect(riddenRoads).toHaveAttribute('aria-pressed', 'true');
    await tripIdeas.do.switchRiddenRoads();
    await expect(map).not.toHaveAttribute('data-ridden-roads');
    await tripIdeas.do.switchRiddenRoads();
    await expect(map).toHaveAttribute('data-ridden-roads', '2');
    expect(askedCount).toBe(askedBefore + 1);

    await on(page).trip.do.close();
    await expect(map).not.toHaveAttribute('data-ridden-roads');
  });
});
