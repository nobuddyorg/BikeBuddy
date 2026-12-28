import { ROUTE_NOT_FOUND, expect, json, staticTest } from '../fixtures/api-mocks';
import { english, message } from '../fixtures/collection-journeys';
import { accountWith, dayOf, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { TWELVE_DAYS, WEEKEND } from '../fixtures/trips';

// What a trip is planned with: the times, stops and roads of a day, nights, hints, ideas and what holds
// for all days.

const FOUND = 'Rüdesheim';
const LINE = {
  lineId: 'aaaaaaaa-0000-4000-8000-000000000001',
  points: [
    [50.1109, 8.6821],
    [49.6, 8.4],
    [49.3, 8.1],
    [49.037, 7.946],
  ] as [number, number][],
  heights: [100, 150, 300, 160],
};
const EXACT = {
  ...WEEKEND,
  days: WEEKEND.days.map((day, index) =>
    index === 0 ? { ...day, stops: [], lineId: LINE.lineId } : day,
  ),
};
/** What the rider rides on day 2, and reaches when. */
const SECOND_DAY = [/09:00/, /10:14.*Château du Haut-Barr/, /10:52.*Mont Sainte-Odile/];

staticTest.describe('a weekend', () => {
  staticTest.use({ mockAccount: accountWith(WEEKEND) });

  staticTest(
    'says when the rider is where, from the time of leaving',
    async ({ collectionApi, on, page }) => {
      await openTrip(page, { on, trip: WEEKEND });
      const day = on(page).tripDay(2);
      await day.do.toggle();
      await expect(day.locators.stops).toHaveText(SECOND_DAY.slice(1));

      await day.locators.departAt.fill('08:00');
      await expect(day.locators.stops.first()).toContainText('09:14');
      await day.do.chooseForStop('Château du Haut-Barr', 'visit');
      await on(page).trip.do.choose('45 min');
      await expect(day.locators.stops.last()).toContainText('10:37');
      await expect
        .poll(() => dayOf(storedTrip(collectionApi, WEEKEND), 2))
        .toMatchObject({ departMinute: 480, stops: [{ visitMinutes: 45 }, {}] });

      await day.do.chooseForStop('Château du Haut-Barr', 'through');
      await expect(day.stop('Château du Haut-Barr')).toContainText(english['trip.stopThrough']);
      await expect(day.locators.stops.last()).toContainText('09:52');
    },
  );

  staticTest(
    'gets a stop where it is least out of the way',
    async ({ collectionApi, on, page }) => {
      await openTrip(page, { on, trip: WEEKEND });
      const { map, trip } = on(page);
      const day = on(page).tripDay(1);
      await day.do.toggle();
      await day.locators.addStop.click();
      await expect(trip.locators.place.input).toBeFocused();
      await trip.do.findPlace(FOUND);
      await expect(day.locators.stops).toHaveText([/Rüdesheim/, /Bad Dürkheim/]);
      await expect(day.stop(FOUND).getByRole('button', { pressed: true })).toBeVisible();
      // The new line is drawn and its length is said.
      await expect(trip.locators.status).toHaveText(/^Day 1 is now \d+ km\.$/);
      await expect(map()).toHaveAttribute('data-lines', '3');
      await expect
        .poll(() => dayOf(storedTrip(collectionApi, WEEKEND), 1).stops.map(({ name }) => name))
        .toEqual([FOUND, 'Bad Dürkheim']);
    },
  );

  staticTest(
    'has roads of its own, or those of the whole trip',
    async ({ collectionApi, on, page }) => {
      const motorwayKm = () => dayOf(storedTrip(collectionApi, WEEKEND), 1).motorwayKm;
      await openTrip(page, { on, trip: WEEKEND });
      const day = on(page).tripDay(1);
      await day.do.toggle();
      await day.do.openRoads();
      await expect(day.locators.motorway).toHaveValue('20');
      await expect(day.locators.roadsAsTrip).toBeHidden();
      await day.locators.motorway.selectOption('50');
      await expect.poll(motorwayKm).toBe(50);

      await day.locators.roadsAsTrip.click();
      await expect(day.locators.motorway).toHaveValue('20');
      await expect.poll(motorwayKm).toBeUndefined();

      await on(page).trip.do.setMotorwayForAll(100);
      await expect(day.locators.motorway).toHaveValue('100');
      await expect.poll(() => storedTrip(collectionApi, WEEKEND).defaults.motorwayKm).toBe(100);
    },
  );

  staticTest(
    'avoids tolls and ferries on every day, or on one alone',
    async ({ collectionApi, on, page }) => {
      const stored = () => {
        const { days, defaults } = storedTrip(collectionApi, WEEKEND);
        return [defaults.avoidTolls, defaults.avoidFerries, days[0].avoidFerries];
      };
      await openTrip(page, { on, trip: WEEKEND });
      await on(page).trip.do.avoidForAll(['tolls', 'ferries']);
      await expect.poll(stored).toEqual([true, true, undefined]);
      const day = on(page).tripDay(1);
      await day.do.toggle();
      await day.do.openRoads();
      await expect(day.locators.avoidTolls).toBeChecked();

      await day.locators.avoidFerries.uncheck();
      await expect.poll(stored).toEqual([true, true, false]);
      await expect(day.locators.avoidFerries).not.toBeChecked();

      await day.locators.roadsAsTrip.click();
      await expect(day.locators.avoidFerries).toBeChecked();
      await expect.poll(stored).toEqual([true, true, undefined]);
    },
  );

  staticTest('keeps what was typed for all days', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { do: act, locators } = on(page).trip;
    const { breaks, departure, root } = locators.defaults;
    await act.openDefaults();
    await departure.fill('07:30');
    await breaks.selectOption('60');
    await page.goBack();
    await expect(root).toBeHidden();
    await act.openDefaults();
    await expect(departure).toHaveValue('07:30');
    await expect(breaks).toHaveValue('60');
  });

  staticTest('carries a title and a note', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const day = on(page).tripDay(1);
    await day.do.choose('note');
    await on(page).trip.do.writeDay({ title: 'Down to the wine', note: 'Fuel up first.' });
    await expect(day.locators.head).toContainText('Down to the wine');
    await expect(day()).not.toContainText('Fuel up first.');
    await day.do.toggle();
    await expect(day()).toContainText('Fuel up first.');
  });

  staticTest('starts elsewhere', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    await on(page).trip.do.changeStart(FOUND);
    await expect(on(page).tripDay(1).locators.head).toContainText(FOUND);
    await expect(on(page).tripDay(3).locators.head).toContainText(FOUND);
  });

  staticTest('warns of a day that is too long', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    await on(page).trip.do.setLongDay(4);
    const day = on(page).tripDay(3);
    await expect(day.locators.warningSign).toBeVisible();
    await day.do.toggle();
    await expect(day.locators.warnings.first()).toContainText('Day 3 is long');
    await expect(on(page).trip.locators.hints).toContainText(['Day 3']);
  });

  staticTest('grows by a day, and by days of rest', async ({ collectionApi, on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { trip } = on(page);
    const { locators } = on(page).tripNight(2);
    await locators.hotel.click();
    await expect(locators.restCount).toHaveText(english['trip.noRestDay']);
    await expect(locators.fewerRests).toBeDisabled();
    await locators.moreRests.click();
    await locators.moreRests.click();
    await expect(locators.restCount).toHaveText('2 rest days');
    // Together one row, between the hotel and the way home.
    await expect(trip.locators.days).toHaveCount(4);
    await expect(on(page).tripDay(3)()).toContainText('3–4');
    await locators.fewerRests.click();
    await expect.poll(() => storedTrip(collectionApi, WEEKEND).days.length).toBe(4);

    await trip.do.addDay();
    await expect(trip.locators.moveNight).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trip.locators.days).toHaveCount(5);
    await expect(trip.locators.buttons.addDay).toBeFocused();
    await expect(on(page).tripDay(5)()).toContainText(english['trip.noEnd']);
  });
});

staticTest.describe('twelve days', () => {
  staticTest.use({ mockAccount: accountWith(TWELVE_DAYS) });

  staticTest('have a plan B for a day', async ({ on, page }) => {
    await openTrip(page, { on, trip: TWELVE_DAYS });
    const day = on(page).tripDay(10);
    await day.do.toggle();
    await expect(day.stop('Schauinsland')).toBeVisible();
    await day.locators.swapPlanB.click();
    await expect(day.locators.stops).toHaveCount(0);
    await day.locators.swapPlanB.click();
    await expect(day.stop('Schauinsland')).toBeVisible();
    await day.locators.removePlanB.click();
    await expect(day.locators.swapPlanB).toBeHidden();

    const other = on(page).tripDay(9);
    await other.do.choose('plan-b');
    await expect(other.locators.head).toContainText(english['trip.planB']);
  });

  staticTest('keep ideas until they have a day', async ({ collectionApi, on, page }) => {
    await openTrip(page, { on, trip: TWELVE_DAYS });
    const { main, trip } = on(page);
    const { idea, ideas } = trip.locators;
    await trip.do.addIdea({ name: 'Glass museum', note: 'Rainy day' });
    await expect(ideas).toHaveCount(3);
    // Nobody knows where it is, so no day can go there.
    await expect(ideas.last().getByTestId('trip-idea-to-day')).toBeHidden();

    await ideas.filter({ hasText: 'Lac de Joux' }).getByTestId('trip-idea-to-day').click();
    await trip.do.choose('Day 6');
    await expect(on(page).tripDay(6).stop('Lac de Joux')).toBeVisible();
    await expect(ideas).toHaveCount(2);

    await ideas.filter({ hasText: 'Glass museum' }).getByTestId('trip-edit-idea').click();
    await expect(idea.note).toHaveValue('Rainy day');
    await idea.remove.click();
    await expect(ideas).toHaveCount(1);
    await main.do.undo();
    await expect(ideas).toHaveCount(2);
    await expect
      .poll(() => storedTrip(collectionApi, TWELVE_DAYS).ideas.map(({ name }) => name))
      .toEqual(['Cheese cellar in Jura', 'Glass museum']);
  });

  staticTest('take an idea on a day of rest, or without an end', async ({ on, page }) => {
    await openTrip(page, { on, trip: TWELVE_DAYS });
    const { choice, ideas } = on(page).trip.locators;
    await ideas.last().getByTestId('trip-idea-to-day').click();
    await expect(choice.root).toContainText('Lac de Joux');
    await expect(choice.answers).toHaveCount(TWELVE_DAYS.days.length);
    await on(page).trip.do.choose('Day 7');
    await expect(on(page).tripDay(7).stop('Lac de Joux')).toBeVisible();

    await on(page).tripDay(7).do.chooseForStop('Lac de Joux', 'to-day');
    await on(page).trip.do.choose('Day 3');
    await expect(on(page).tripDay(3).stop('Lac de Joux')).toBeVisible();
  });

  staticTest('remind of a hotel that is still to be cancelled', async ({ on, page }) => {
    await openTrip(page, { on, trip: TWELVE_DAYS });
    const { trip } = on(page);
    const { hints, toCancel } = trip.locators;
    await expect(toCancel).toContainText('Hotel Old Mill');
    await expect(hints).toHaveText([
      new RegExp(message('trip.hint.toCancel', { place: 'Hotel Old Mill' })),
    ]);
    await trip.do.settleHint('Hotel Old Mill');
    await expect(hints).toHaveCount(0);
    await expect(toCancel).toBeHidden();
  });
});

staticTest.describe('an exact line', () => {
  staticTest.use({ mockAccount: accountWith(EXACT) });

  staticTest('becomes stops that can be moved', async ({ collectionApi, on, page }) => {
    collectionApi.route(EXACT.id, LINE);
    await openTrip(page, { on, trip: EXACT });
    const day = on(page).tripDay(1);
    await day.do.toggle();
    await expect(day()).toContainText(english['trip.exactLine']);
    await expect(day.locators.addStop).toBeHidden();
    await day.locators.makeMovable.click();
    await expect(day.locators.makeMovable).toBeHidden();
    await expect(day.locators.stops).not.toHaveCount(0);
    await expect.poll(() => dayOf(storedTrip(collectionApi, EXACT), 1).lineId).toBeUndefined();
  });
});

staticTest.describe('a day without a route', () => {
  staticTest.use({
    mockAccount: accountWith(WEEKEND),
    allowedConsoleErrors: { matching: [/status of 422/] },
  });

  staticTest('says why, and is asked for again', async ({ collectionApi, on, page }) => {
    collectionApi.forgetRoutes();
    let isRefused = true;
    await page.route('**/api/v1/collections/*/routes', (route) =>
      isRefused ? json(route, { status: 422, body: ROUTE_NOT_FOUND }) : route.fallback(),
    );
    await openTrip(page, { on, trip: WEEKEND });
    const day = on(page).tripDay(1);
    await expect(day()).toContainText(english['errors.routeNotFound']);
    isRefused = false;
    await day.locators.retryRoute.click();
    await expect(day()).not.toContainText(english['errors.routeNotFound']);
    await expect(day.locators.head).not.toContainText('about');
  });
});
