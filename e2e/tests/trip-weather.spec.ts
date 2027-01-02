import type { Page } from '@playwright/test';
import { expect } from '../fixtures/api-mocks';
import { english, message } from '../fixtures/collection-journeys';
import type { MockTrip } from '../fixtures/collection-api';
import { gate } from '../fixtures/planner-journeys';
import { accountWith, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { FOUR_WEEKS, OVER, TWELVE_DAYS, WEEKEND } from '../fixtures/trips';
import { DRY, STORM, missingFrom, rainBetween, type Weather } from '../fixtures/weather-api';
import { weatherTest } from '../fixtures/weather-test';
import { boxOf } from '../geometry';

// What the weather of a trip says on its days, how seldom it is asked for, and what the rider can do
// about rain with one press.

const FORECAST = 'https://api.open-meteo.com/v1/forecast?**';
const [FRIDAY, SATURDAY] = ['2090-06-02', '2090-06-03'];
const HALF_DAY_RAIN = rainBetween({ from: 10, to: 13, date: SATURDAY });

/** The same weekend with nothing booked yet. */
const NOTHING_BOOKED: MockTrip = {
  ...WEEKEND,
  stays: WEEKEND.stays.map((stay) => ({ ...stay, status: 'idea' })),
};

/** Holds the forecast back until the answer of this is called. */
async function holdForecast(page: Page) {
  const { open, opened } = gate();
  await page.route(FORECAST, async (route) => {
    await opened;
    await route.fallback();
  });
  return open;
}

weatherTest.use({ mockAccount: accountWith(WEEKEND, FOUR_WEEKS, TWELVE_DAYS, OVER) });

weatherTest.describe('the weather of the next days', () => {
  weatherTest('stands on each card, with its age and its source', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { tripWeather } = on(page);

    for (const number of [1, 2, 3]) {
      await expect(tripWeather.day(number).sky).toHaveText(/^Mostly clear \d\d°C$/);
      await expect(tripWeather.day(number).trend).toBeHidden();
    }
    await expect(tripWeather.locators.text).toHaveText(message('weather.asOf', { time: '08:00' }));
    await expect(tripWeather.locators.credit).toHaveText(english['weather.credit']);
    await expect(tripWeather.locators.credit).toHaveAttribute('href', 'https://open-meteo.com/');
    await expect(on(page).trip.dayHead(1)).toHaveAccessibleName(/Mostly clear \d\d°C/);
  });

  weatherTest('is that of the hour the rider is there', async ({ on, page, weatherApi }) => {
    weatherApi.show((moment) => ({ temperature_2m: moment.hour }));
    await openTrip(page, { on, trip: WEEKEND });
    await on(page).tripDay(2).do.toggle();

    await expect(on(page).tripWeather.day(2).times).toHaveText([
      /^09:00 Mostly clear 9°C$/,
      /^10:14 Mostly clear 10°C$/,
      /^10:52 Mostly clear 11°C$/,
      /^11:58 Mostly clear 12°C$/,
    ]);
    await expect(on(page).tripWeather.day(2).advice).toHaveText(english['weather.looksDry']);
    await on(page).a11y.check('a day with its weather');
  });

  weatherTest('warns on the card and in the day', async ({ on, page, weatherApi }) => {
    weatherApi.show(STORM);
    await openTrip(page, { on, trip: WEEKEND });
    const { trip } = on(page);
    const storm = message('weather.warn.storm', { speed: '78 km/h' });

    await expect(on(page).tripDay(1).locators.warningSign).toBeHidden();
    const { warningSign } = on(page).tripDay(3).locators;
    await expect(warningSign).toContainText(storm);
    // Orange, as the app's own blue would make it look like a button.
    await expect(warningSign.locator('svg')).toHaveCSS('color', 'rgb(150, 79, 28)');
    const hint = message('trip.hint.storm', { number: 3, speed: '78 km/h' });
    // The whole line leads there.
    const line = trip.locators.hints.filter({ hasText: hint });
    const [row, button] = [await boxOf(line), await boxOf(line.getByRole('button'))];
    expect(button.width).toBeCloseTo(row.width, 0);
    expect(button.height).toBeGreaterThanOrEqual(44);
    await trip.do.settleHint(hint);
    await expect(trip.dayHead(3)).toHaveAttribute('aria-expanded', 'true');
    await expect(on(page).tripDay(3).locators.warnings.filter({ hasText: storm })).toBeVisible();
  });

  weatherTest('is missing where nobody knows it', async ({ on, page, weatherApi }) => {
    weatherApi.show(missingFrom(SATURDAY));
    await openTrip(page, { on, trip: WEEKEND });
    const { tripWeather } = on(page);

    await expect(tripWeather.day(1).sky).toBeVisible();
    await expect(tripWeather.day(2).sky).toBeHidden();
    await on(page).tripDay(2).do.toggle();
    await expect(tripWeather.day(2).times).toHaveText(['09:00', '10:14', '10:52', '11:58']);
    await expect(tripWeather.day(2).advice).toHaveText(english['weather.partlyUnknown']);
  });
});

weatherTest.describe('further away', () => {
  weatherTest('it is a trend, and then from when on there is one', async ({ on, page }) => {
    await openTrip(page, { on, trip: FOUR_WEEKS });
    const { tripWeather } = on(page);

    await expect(tripWeather.day(1).trend).toHaveText(english['weather.trend']);
    await on(page).tripDay(1).do.toggle();
    await expect(tripWeather.day(1).note).toHaveText(english['weather.trendHint']);
    await expect(tripWeather.day(1).advice).toBeHidden();

    await expect(tripWeather.day(9).sky).toBeHidden();
    await on(page).tripDay(9).do.toggle();
    await expect(tripWeather.day(9).note).toHaveText(
      message('weather.forecastFrom', { date: 'Mon 5 Jun' }),
    );
  });

  for (const trip of [TWELVE_DAYS, OVER]) {
    const why = trip === OVER ? 'over' : 'without a date';

    weatherTest(`a trip that is ${why} has none`, async ({ on, page, weatherApi }) => {
      await page.goto(`/#/collection/${trip.id}`);
      await on(page).tripDay(1).do.toggle();

      await expect(on(page).tripWeather.day(1).times.first()).toHaveText('09:00');
      await expect(on(page).tripWeather.day(1).note).toBeHidden();
      await expect(on(page).tripWeather()).toBeHidden();
      expect(weatherApi.forecast.asked()).toEqual([]);
    });
  }
});

weatherTest.describe('rain on the way', () => {
  weatherTest(
    'is left out by leaving at another time',
    async ({ collectionApi, on, page, weatherApi }) => {
      weatherApi.show(HALF_DAY_RAIN);
      await openTrip(page, { on, trip: WEEKEND });
      const { main, tripWeather } = on(page);
      const { departAt } = on(page).tripDay(2).locators;
      await on(page).tripDay(2).do.toggle();
      const { advice, leaveAt } = tripWeather.day(2);

      const span = message('weather.span', { from: '10:00', to: '11:58' });
      await expect(advice).toContainText(message('weather.rainOnWay', { times: span }));
      await expect(leaveAt).toHaveText(message('weather.leaveDry', { time: '07:00' }));
      await leaveAt.click();
      await expect(departAt).toHaveValue('07:00');
      await expect(advice).toHaveText(english['weather.looksDry']);
      const departMinute = () => storedTrip(collectionApi, WEEKEND).days[1].departMinute;
      await expect.poll(departMinute).toBe(420);

      await main.do.undo();
      await expect(departAt).toHaveValue('09:00');
      await expect(leaveAt).toBeVisible();
      await expect.poll(departMinute).toBeUndefined();
    },
  );

  weatherTest('is worth a look, settled there and taken back', async ({ on, page, weatherApi }) => {
    weatherApi.show(HALF_DAY_RAIN);
    await openTrip(page, { on, trip: WEEKEND });
    const { trip, tripWeather } = on(page);
    const span = message('weather.span', { from: '10:00', to: '11:58' });
    const hint = message('trip.hint.rain', { number: 2, times: span });

    await expect(tripWeather.day(2).sky).toHaveText(/^Rain \d\d°C$/);
    await expect(trip.locators.hints).toHaveText([new RegExp(hint)]);
    await trip.do.settleHint(hint);
    await expect(trip.locators.hints).toHaveCount(0);
    await expect(tripWeather.day(2).sky).toHaveText(/^Mostly clear \d\d°C$/);
    await trip.do.undo();
    await expect(trip.locators.hints).toHaveCount(1);
  });
});

weatherTest.describe('the driest start', () => {
  const WET_FRIDAY: Weather = rainBetween({ from: 0, to: 24, date: FRIDAY });
  weatherTest.use({ mockAccount: accountWith(NOTHING_BOOKED) });

  weatherTest(
    'is one press away while nothing is booked',
    async ({ collectionApi, on, page, weatherApi }) => {
      weatherApi.show(WET_FRIDAY);
      await openTrip(page, { on, trip: NOTHING_BOOKED });
      const { trip } = on(page);
      const startDate = () => storedTrip(collectionApi, NOTHING_BOOKED).startDate;

      await trip.do.settleHint(message('trip.hint.dryStart.one', { date: 'Sat 3 Jun', count: 1 }));
      await expect.poll(startDate).toBe(SATURDAY);
      await expect(on(page).tripWeather.day(1).sky).toHaveText(/^Mostly clear/);
      await trip.do.undo();
      await expect.poll(startDate).toBe(FRIDAY);
      // The other dates were in the first answer.
      expect(weatherApi.forecast.asked()).toHaveLength(1);
    },
  );
});

weatherTest.describe('another order at one hotel', () => {
  const DATED: MockTrip = { ...TWELVE_DAYS, startDate: FRIDAY };
  weatherTest.use({ mockAccount: accountWith(DATED) });

  weatherTest(
    'puts the day of rest on the wet day',
    async ({ collectionApi, on, page, weatherApi }) => {
      // A day of rest, and the loop of the day after it.
      const [rest, loop] = DATED.days.slice(2, 4).map(({ id }) => id);
      weatherApi.show(rainBetween({ from: 0, to: 24, date: '2090-06-05' }));
      await openTrip(page, { on, trip: DATED });
      const { trip } = on(page);
      const inBetween = () =>
        storedTrip(collectionApi, DATED)
          .days.slice(2, 4)
          .map(({ id }) => id);

      await trip.locators.buttons.allHints.click();
      await trip.do.settleHint(message('trip.hint.dryOrder', { place: 'Hotel on the Canal' }));
      await expect.poll(inBetween).toEqual([loop, rest]);
      await expect(on(page).tripWeather.day(3).sky).toHaveText(/^Mostly clear/);
      await trip.do.undo();
      await expect.poll(inBetween).toEqual([rest, loop]);
    },
  );
});

weatherTest.describe('Open-Meteo', () => {
  weatherTest.use({ allowedConsoleErrors: { matching: [/api\.open-meteo\.com/] } });

  weatherTest('is asked once for all places', async ({ on, page, weatherApi }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { trip, trips, tripWeather } = on(page);
    await expect(tripWeather.day(3).sky).toBeVisible();
    const [places] = weatherApi.forecast.asked();
    expect(new Set(places.map(({ lat, lon }) => `${lat},${lon}`)).size).toBe(places.length);

    await on(page).tripDay(2).do.toggle();
    await on(page).tripDay(2).do.choose('optional');
    await trip.do.close();
    await trips.row(WEEKEND.name).click();
    await expect(tripWeather.day(3).sky).toBeVisible();
    expect(weatherApi.forecast.asked()).toHaveLength(1);
  });

  weatherTest('is asked again after two hours', async ({ on, page, weatherApi }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { tripWeather } = on(page);
    const asOf = (time: string) => message('weather.asOf', { time });
    await expect(tripWeather.locators.text).toHaveText(asOf('08:00'));

    await weatherApi.setClock('2090-06-01T09:59:00+02:00');
    await on(page).tripDay(2).do.choose('optional');
    await weatherApi.setClock('2090-06-01T10:00:00+02:00');
    expect(weatherApi.forecast.asked()).toHaveLength(1);
    // As when the phone comes out of the pocket.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(tripWeather.locators.text).toHaveText(asOf('10:00'));
    expect(weatherApi.forecast.asked()).toHaveLength(2);
  });

  weatherTest(
    'that refuses is left alone until the rider asks',
    async ({ on, page, weatherApi }) => {
      weatherApi.forecast.breakDown(429);
      await openTrip(page, { on, trip: WEEKEND });
      const { tripWeather } = on(page);
      const { locators } = tripWeather;
      await expect(locators.text).toHaveText(english['weather.unavailable']);
      await expect(locators.credit).toBeHidden();
      await expect(tripWeather.day(1).sky).toBeHidden();
      await on(page).tripDay(2).do.toggle();
      await on(page).tripDay(2).do.choose('optional');
      expect(weatherApi.forecast.asked()).toHaveLength(1);

      await locators.retry.press('Enter');
      await expect.poll(() => weatherApi.forecast.asked().length).toBe(2);
      await expect(locators.text).toHaveText(english['weather.unavailable']);
      await expect(locators.retry).toBeFocused();
      await on(page).main.do.scrollToTop();
      await on(page).a11y.check('a trip whose weather is down');

      weatherApi.forecast.repair();
      await locators.retry.press('Enter');
      await expect(tripWeather.day(1).sky).toBeVisible();
      await expect(locators.retry).toBeHidden();
      await expect(locators.credit).toBeFocused();
    },
  );

  weatherTest('that is down is asked a second time, once', async ({ on, page, weatherApi }) => {
    weatherApi.forecast.breakDown(503);
    await openTrip(page, { on, trip: WEEKEND });
    await expect(on(page).tripWeather.locators.text).toHaveText(english['weather.unavailable']);
    expect(weatherApi.forecast.asked()).toHaveLength(2);
  });
});

weatherTest.describe('an answer that comes late', () => {
  weatherTest('is not missed before it had its time', async ({ on, page, weatherApi }) => {
    weatherApi.show(DRY);
    await openTrip(page, { on, trip: WEEKEND });
    const { trip, tripWeather } = on(page);
    await trip.dayHead(3).click();
    const { advice, times } = tripWeather.day(3);
    await expect(advice).toHaveText(english['weather.looksDry']);
    const answer = await holdForecast(page);
    const asked = page.waitForRequest(FORECAST);
    await trip.do.changeStart('Munster');
    await asked;
    await expect(times.last()).toHaveText(/^\d\d:\d\d$/);
    await expect(advice).toBeHidden();

    answer();
    await expect(advice).toHaveText(english['weather.looksDry']);
  });

  weatherTest('says so, and holds nothing up', async ({ on, page }) => {
    const answer = await holdForecast(page);
    await openTrip(page, { on, trip: WEEKEND });
    const { tripWeather } = on(page);
    await expect(tripWeather.locators.text).toHaveText(english['weather.loading']);
    await on(page).tripDay(2).do.toggle();
    await expect(tripWeather.day(2).times.first()).toHaveText('09:00');

    answer();
    await expect(tripWeather.day(2).times.first()).toHaveText('09:00 Mostly clear 18°C');
  });

  weatherTest('is kept for when the trip is opened again', async ({ on, page, weatherApi }) => {
    const answer = await holdForecast(page);
    await openTrip(page, { on, trip: WEEKEND });
    const { trip, trips, tripWeather } = on(page);
    await expect(tripWeather.locators.text).toHaveText(english['weather.loading']);
    await trip.do.close();
    const answered = page.waitForResponse(FORECAST);
    answer();
    await answered;
    await expect(trips.row(WEEKEND.name)).toBeVisible();

    await trips.row(WEEKEND.name).click();
    await expect(tripWeather.day(1).sky).toBeVisible();
    expect(weatherApi.forecast.asked()).toHaveLength(1);
  });

  weatherTest('shows the weather of the trip that is open by then', async ({ on, page }) => {
    const answer = await holdForecast(page);
    await openTrip(page, { on, trip: WEEKEND });
    await on(page).trip.do.close();
    await on(page).trips.do.open(FOUR_WEEKS.name);
    await expect(on(page).tripWeather.locators.text).toHaveText(english['weather.loading']);
    answer();
    await expect(on(page).tripWeather.day(1).trend).toBeVisible();
  });
});

for (const width of [390, 320]) {
  weatherTest.describe(`${width} pixels wide`, () => {
    weatherTest.use({ viewport: { width, height: 800 }, hasTouch: true, locale: 'de-DE' });

    weatherTest('the weather keeps within its card', async ({ on, page, weatherApi }) => {
      weatherApi.show(HALF_DAY_RAIN);
      await openTrip(page, { on, trip: WEEKEND });
      await on(page).trip.dayHead(2).tap();
      const { leaveAt } = on(page).tripWeather.day(2);
      await expect(leaveAt).toBeVisible();
      const [card, button] = await Promise.all(
        [on(page).tripDay(2)(), leaveAt].map((one) => one.boundingBox()),
      );
      expect(button!.x + button!.width).toBeLessThanOrEqual(card!.x + card!.width);
      expect(button!.height).toBeGreaterThanOrEqual(44);
      const isWider = () =>
        page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(await isWider()).toBe(false);
    });
  });
}
