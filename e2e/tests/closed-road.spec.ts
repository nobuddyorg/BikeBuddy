import { expect } from '../fixtures/api-mocks';
import { NOT_CHECKED, NO_WAY_ROUND, PASS_CLOSED } from '../fixtures/closure-api';
import { accountWith, dayOf, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { OVER_A_PASS, WEEKEND } from '../fixtures/trips';
import { weatherTest } from '../fixtures/weather-test';

const PHONE = { width: 390, height: 844 };
const OVER_IT = OVER_A_PASS.days[0].id;
const CLOSED = 'According to OpenStreetMap, a road on this day is closed at this time.';
const NOTHING_KNOWN = { closed: false } as const;

weatherTest.use({ mockAccount: accountWith(OVER_A_PASS, WEEKEND) });

weatherTest.describe('a road that is closed on the day', () => {
  weatherTest('is asked for once, when its day is opened', async ({ on, page, weatherApi }) => {
    await openTrip(page, { on, trip: OVER_A_PASS });
    const { a11y, closedRoad, trip } = on(page);
    weatherApi.closures.show(PASS_CLOSED);
    expect(weatherApi.closures.asked()).toEqual([]);

    await trip.dayHead(1).click();
    await expect(closedRoad()).toContainText(`${CLOSED} Detour: 51 km.`);
    await expect(trip.locators.hints).toHaveText([/^Day 1: according to OpenStreetMap/]);
    await a11y.check('a closed road');

    await trip.dayHead(2).click();
    await expect(closedRoad()).toHaveCount(0);
    await expect(trip.locators.hints).toHaveCount(1);
    await trip.dayHead(1).click();
    await expect(closedRoad()).toBeVisible();
    expect(weatherApi.closures.asked()).toEqual([OVER_IT]);
  });

  weatherTest(
    'is gone round, and that is taken back',
    async ({ collectionApi, on, page, weatherApi }) => {
      weatherApi.closures.show(PASS_CLOSED);
      await openTrip(page, { on, trip: OVER_A_PASS });
      const { closedRoad, main, trip, tripMap } = on(page);
      await trip.dayHead(1).click();
      await expect(closedRoad.locators.goRound).toBeVisible();

      weatherApi.closures.show(NOTHING_KNOWN);
      await closedRoad.locators.goRound.click();

      await expect(tripMap.locators.closures).toHaveCount(1);
      await expect(closedRoad()).toHaveCount(0);
      await expect(trip.locators.hints).toHaveCount(0);
      const avoided = () => dayOf(storedTrip(collectionApi, OVER_A_PASS), 1).avoid;
      await expect.poll(avoided).toEqual([PASS_CLOSED.closed && PASS_CLOSED.at]);
      // It is another route now, so its roads are asked for anew.
      await expect.poll(() => weatherApi.closures.asked()).toEqual([OVER_IT, OVER_IT]);

      await main.do.undo();

      await expect(tripMap.locators.closures).toHaveCount(0);
      await expect.poll(avoided).toBeUndefined();
      await expect(closedRoad()).toContainText(CLOSED);
      expect(weatherApi.closures.asked()).toHaveLength(2);
    },
  );

  weatherTest('is gone round from "Worth a look" too', async ({ on, page, weatherApi }) => {
    weatherApi.closures.show(PASS_CLOSED);
    await openTrip(page, { on, trip: OVER_A_PASS });
    const { trip, tripMap } = on(page);
    await trip.dayHead(1).click();
    await expect(trip.locators.hints).toHaveCount(1);
    await trip.dayHead(2).click();
    weatherApi.closures.show(NOTHING_KNOWN);

    await trip.do.settleHint('Detour: 51 km');
    await expect(trip.locators.hints).toHaveCount(0);
    await trip.dayHead(1).click();
    await expect(tripMap.locators.closures).toHaveCount(1);

    await trip.do.undo();
    await expect(tripMap.locators.closures).toHaveCount(0);
  });

  weatherTest('has no button where there is no way round', async ({ on, page, weatherApi }) => {
    weatherApi.closures.show(NO_WAY_ROUND);
    await openTrip(page, { on, trip: OVER_A_PASS });
    const { closedRoad, trip } = on(page);

    await trip.dayHead(1).click();
    await expect(closedRoad()).toHaveText(`${CLOSED} No way round it was found.`);
    await expect(closedRoad().getByRole('button')).toHaveCount(0);

    await trip.dayHead(2).click();
    await trip.do.settleHint('No way round it was found.');
    await expect(trip.dayHead(1)).toHaveAttribute('aria-expanded', 'true');
  });

  weatherTest('is asked for anew at another hour or date', async ({ on, page, weatherApi }) => {
    await openTrip(page, { on, trip: OVER_A_PASS });
    const { trip, tripDay } = on(page);
    await trip.dayHead(1).click();
    await expect.poll(() => weatherApi.closures.asked()).toHaveLength(1);

    weatherApi.closures.show(PASS_CLOSED);
    const { departAt } = tripDay(1).locators;
    await departAt.fill('11:00');
    await departAt.blur();
    await expect(trip.locators.hints).toHaveCount(1);
    await trip.locators.buttons.later.click();
    await expect.poll(() => weatherApi.closures.asked()).toHaveLength(3);
  });
});

weatherTest.describe('closed roads that nothing is known of', () => {
  weatherTest('are never said to be open', async ({ on, page, weatherApi }) => {
    await openTrip(page, { on, trip: OVER_A_PASS });
    const { closedRoad, trip } = on(page);

    await trip.dayHead(1).click();
    await expect.poll(() => weatherApi.closures.asked()).toEqual([OVER_IT]);
    await expect(trip.day(1)).toContainText('Parts are open at certain times only');
    await expect(closedRoad()).toHaveCount(0);
  });

  weatherTest('are said to be unchecked where they are', async ({ on, page, weatherApi }) => {
    weatherApi.closures.show(NOT_CHECKED);
    await openTrip(page, { on, trip: OVER_A_PASS });
    const { closedRoad, trip } = on(page);

    await trip.dayHead(1).click();

    await expect(closedRoad()).toHaveText('Closed roads could not be checked.');
    await expect(trip.locators.hints).toHaveCount(0);
  });

  weatherTest('are not asked for on other roads', async ({ on, page, weatherApi }) => {
    const { trip } = on(page);
    for (const [other, day] of [
      [OVER_A_PASS, 2],
      [WEEKEND, 1],
    ] as const) {
      await openTrip(page, { on, trip: other });
      await trip.dayHead(day).click();
      await expect(trip.day(day)).toContainText(/\d+ km/);
    }
    expect(weatherApi.closures.asked()).toEqual([]);
  });

  weatherTest.describe('on a trip without a date', () => {
    const UNDATED = { ...OVER_A_PASS, startDate: undefined };
    weatherTest.use({ mockAccount: accountWith(UNDATED) });

    weatherTest('are not asked for', async ({ on, page, weatherApi }) => {
      await openTrip(page, { on, trip: UNDATED });
      const { trip } = on(page);

      await trip.dayHead(1).click();
      await expect(trip.day(1)).toContainText('Parts are open at certain times only');
      expect(weatherApi.closures.asked()).toEqual([]);
    });
  });
});

weatherTest.describe('while the routing server is down', () => {
  weatherTest.use({ allowedConsoleErrors: { matching: [/503/] } });

  weatherTest(
    'a day says so, and is asked for when it is opened again',
    async ({ on, page, weatherApi }) => {
      weatherApi.closures.breakDown(503, 'routingUnavailable');
      await openTrip(page, { on, trip: OVER_A_PASS });
      const { closedRoad, trip } = on(page);
      await trip.dayHead(1).click();

      // Tried three times, two and four seconds apart.
      await expect(closedRoad()).toHaveText('Closed roads could not be checked.', {
        timeout: 15_000,
      });
      expect(weatherApi.closures.asked()).toHaveLength(3);

      weatherApi.closures.repair();
      weatherApi.closures.show(PASS_CLOSED);
      await trip.dayHead(1).click();
      await trip.dayHead(1).click();
      await expect(closedRoad()).toContainText(CLOSED);
    },
  );
});

weatherTest.describe('on a phone', () => {
  weatherTest.use({ viewport: PHONE, hasTouch: true });

  for (const width of [PHONE.width, 320]) {
    weatherTest(`a closed road fits ${width} pixels`, async ({ on, page, weatherApi }) => {
      await page.setViewportSize({ ...PHONE, width });
      weatherApi.closures.show(PASS_CLOSED);
      await openTrip(page, { on, trip: OVER_A_PASS });
      const { closedRoad, trip } = on(page);
      await trip.dayHead(1).click();

      const { goRound } = closedRoad.locators;
      await goRound.scrollIntoViewIfNeeded();
      const { height } = (await goRound.boundingBox()) ?? { height: 0 };
      expect(height).toBeGreaterThanOrEqual(44);
      const beyond = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(beyond).toBe(0);
    });
  }
});
