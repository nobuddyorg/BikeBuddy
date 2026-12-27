import type { Locator, Page } from '@playwright/test';
import { expect } from '../fixtures/api-mocks';
import { english, message } from '../fixtures/collection-journeys';
import type { On } from '../fixtures/planner-journeys';
import { accountWith, openTrip } from '../fixtures/trip-journeys';
import { FOUR_WEEKS, TWELVE_DAYS, WEEKEND } from '../fixtures/trips';
import { DRY, rainBetween } from '../fixtures/weather-api';
import { weatherTest } from '../fixtures/weather-test';
import { boxOf, tapHeightOf } from '../geometry';

// The rain through a whole day of a trip: the pictures of the Deutscher Wetterdienst below its line, and
// the rider where they are at that time. All pictures are canned (fixtures/rain-pictures.ts).

const RADAR = 'dwd:Niederschlagsradar';
const HOURLY = 'dwd:Icon-eu_reg00625_fd_sl_TOTPREC01H';
const THREE_HOURS = 'dwd:Icon-eu_reg00625_fd_sl_TOTPREC03H';
const GLOBAL = 'dwd:Icon_reg025_fd_sl_TOTPREC03H';
const PICTURES = 'https://maps.dwd.de/geoserver/dwd/wms?**';
const HOURS = 24;

/** On the way from 09:00 to 11:57, over Bad Dürkheim at 10:37, with a break from 11:00 to 11:20. */
const FIRST_DAY = 1;

/** A scan of the page takes longer than two steps of playing, or than the pause after moving the map. */
const LONG_ENOUGH = 'the rain map at rest';

weatherTest.use({ mockAccount: accountWith(WEEKEND, FOUR_WEEKS, TWELVE_DAYS) });

async function openRainMap(page: Page, { on, day = FIRST_DAY }: { on: On; day?: number }) {
  await openTrip(page, { on, trip: WEEKEND });
  await on(page).trip.dayHead(day).click();
  await on(page).map.do.settle();
  await on(page).rainMap.do.open();
}

const minuteOf = async (time: Locator) => Number(await time.inputValue());

weatherTest.describe('the rain map of a day', () => {
  weatherTest(
    'asks for pictures only on a tap, those of the ride first',
    async ({ on, page, weatherApi }) => {
      const { rainMap, trip } = on(page);
      await openTrip(page, { on, trip: WEEKEND });
      await expect(rainMap.locators.button).toBeHidden();
      await trip.dayHead(FIRST_DAY).click();
      await expect(rainMap.locators.button).toBeVisible();
      expect(weatherApi.rain.asked()).toEqual([]);

      await rainMap.do.open();
      const asked = weatherApi.rain.asked();
      expect(asked).toHaveLength(HOURS);
      expect(new Set(asked.map(({ layer }) => layer))).toEqual(new Set([HOURLY]));
      // Until 10:00, 11:00 and 12:00 in Paris; the first two are asked for together.
      expect(asked.slice(0, 3).map(({ time }) => time.slice(5, 16))).toEqual([
        ...['06-02T08:00', '06-02T09:00', '06-02T10:00'],
      ]);
    },
  );

  weatherTest('says in words where the rider is and gets wet', async ({ on, page, weatherApi }) => {
    weatherApi.show(rainBetween({ from: 10, to: 14 }));
    await openRainMap(page, { on });
    const { a11y, rainMap } = on(page);
    const { button, credit, picture, rider, text, time } = rainMap.locators;
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(time).toBeFocused();
    await expect(time).toHaveValue('540');
    await expect(time).toHaveAttribute('aria-valuetext', '09:00, It looks dry where you are.');
    await expect(picture).toBeVisible();
    await expect(rider).toHaveText('You at 09:00');
    await expect(credit).toHaveText(/^Deutscher Wetterdienst/);
    await expect(credit).toHaveAttribute('href', 'https://www.dwd.de/copyright');
    await a11y.check('the rain map');
    const start = await boxOf(rider);

    await rainMap.do.goTo('10:30');
    await expect(text).toHaveText('You ride in the rain near Bad Dürkheim.');
    await expect(rider).toHaveText('You at 10:30');
    expect((await boxOf(rider)).y).toBeGreaterThan(start.y + 50);
    // Between two places no name is near.
    await rainMap.do.goTo('10:00');
    await expect(text).toHaveText(english['rain.rainHere']);
    // On a break, and in the hotel.
    await rainMap.do.goTo('11:15');
    await expect(text).toHaveText(english['rain.wetHere']);
    await rainMap.do.goTo('13:45');
    await expect(text).toHaveText(english['rain.wetHere']);
    await time.press('ArrowRight');
    await expect(time).toHaveAttribute('aria-valuetext', '14:00, It looks dry where you are.');
  });

  weatherTest('ends with Back, Escape, its cross or its button', async ({ on, page }) => {
    await openRainMap(page, { on });
    const { map, rainMap, trip } = on(page);
    const { button, picture, rider } = rainMap.locators;
    const expectClosed = async () => {
      await expect(rainMap()).toBeHidden();
      await expect(button).toBeFocused();
      await expect(button).toHaveAttribute('aria-pressed', 'false');
      await expect(rider).toHaveCount(0);
      await expect(picture).toHaveCount(0);
      await expect(trip.dayHead(FIRST_DAY)).toHaveAttribute('aria-expanded', 'true');
      await expect(map()).toHaveAttribute('data-selected-line', WEEKEND.days[0].id);
    };
    await page.goBack();
    await expectClosed();
    await rainMap.do.open();
    await page.keyboard.press('Escape');
    await expectClosed();
    await rainMap.do.open();
    await rainMap.do.close();
    await expectClosed();
    await rainMap.do.open();
    await button.click();
    await expectClosed();
  });

  weatherTest('counts for the day until another is opened', async ({ on, page, weatherApi }) => {
    // Rain that only the pictures have.
    weatherApi.rain.show(rainBetween({ from: 10, to: 11 }));
    await openTrip(page, { on, trip: WEEKEND });
    const { rainMap, trip, tripWeather } = on(page);
    const { advice } = tripWeather.day(FIRST_DAY);
    const times = message('weather.span', { from: '10:00', to: '11:00' });
    await trip.dayHead(FIRST_DAY).click();
    await expect(advice).toHaveText(english['weather.looksDry']);

    await rainMap.do.open();
    await expect(advice).toContainText(message('weather.rainOnWay', { times }));
    await expect(trip.locators.hints).toHaveText([
      new RegExp(message('trip.hint.rain', { number: FIRST_DAY, times })),
    ]);
    await rainMap.do.close();
    await expect(advice).toContainText(message('weather.rainOnWay', { times }));

    await trip.dayHead(2).click();
    await trip.dayHead(FIRST_DAY).click();
    await expect(advice).toHaveText(english['weather.looksDry']);
    await expect(trip.locators.hints).toHaveCount(0);
  });

  weatherTest('stays the same while the map is moved', async ({ on, page, weatherApi }) => {
    weatherApi.rain.show(rainBetween({ from: 10, to: 11 }));
    await openRainMap(page, { on });
    const { map, tripWeather } = on(page);
    const { advice } = tripWeather.day(FIRST_DAY);
    const asked = () => weatherApi.rain.asked().length;
    const found = (await advice.textContent()) ?? '';
    expect(found).toContain('10:00 to 11:00');

    for (const [zoom, times] of [
      ['Zoom out', 4],
      ['Zoom in', 7],
    ] as const) {
      const before = asked();
      for (let press = 0; press < times; press += 1) {
        await page.getByRole('button', { name: zoom }).click();
        await map.do.settle();
      }
      await expect.poll(asked).toBeGreaterThan(before);
      await on(page).rainMap.do.settle();
      await expect(advice).toHaveText(found);
    }
  });

  weatherTest('does not count the next morning', async ({ on, page, weatherApi }) => {
    weatherApi.rain.show(rainBetween({ from: 10, to: 11 }));
    await openRainMap(page, { on });
    const { rainMap } = on(page);
    const { advice } = on(page).tripWeather.day(FIRST_DAY);
    const rain = message('weather.rainOnWay', {
      times: message('weather.span', { from: '10:00', to: '11:00' }),
    });
    await expect(advice).toContainText(rain);
    const wakeUpAt = async (time: string) => {
      await weatherApi.setClock(time);
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    };

    weatherApi.rain.show(DRY);
    await wakeUpAt('2090-06-01T22:00:00+02:00');
    // Still open, it asks for the pictures of now.
    await expect.poll(() => weatherApi.rain.asked().length).toBe(2 * HOURS);
    await rainMap.do.settle();
    await expect(advice).toHaveText(english['weather.looksDry']);

    weatherApi.rain.show(rainBetween({ from: 10, to: 11 }));
    await rainMap.do.close();
    // By then there is a newer run: the browser may still hold the pictures of the one before.
    await weatherApi.setClock('2090-06-01T23:00:00+02:00');
    await rainMap.do.open();
    await expect(advice).toContainText(rain);
    await rainMap.do.close();
    await wakeUpAt('2090-06-02T07:00:00+02:00');
    await expect(advice).toHaveText(english['weather.looksDry']);
  });

  weatherTest(
    'without the rain of the hourly forecast says so',
    async ({ on, page, weatherApi }) => {
      weatherApi.forecast.show(rainBetween({ from: 10, to: 11 }));
      await openRainMap(page, { on });
      const { advice } = on(page).tripWeather.day(FIRST_DAY);
      const times = message('weather.span', { from: '10:00', to: '11:00' });
      const rain = message('weather.rainOnWay', { times });
      await expect(advice).toContainText(`${rain}. ${english['weather.disagree']}`);
    },
  );
});

weatherTest.describe('playing', () => {
  weatherTest('goes on by a quarter of an hour until it is stopped', async ({ on, page }) => {
    await openRainMap(page, { on });
    const { a11y, rainMap } = on(page);
    const { play, time } = rainMap.locators;
    await expect(play).toHaveAccessibleName(english['rain.play']);
    await play.click();
    await expect(play).toHaveAccessibleName(english['rain.pause']);
    await expect.poll(() => minuteOf(time)).toBeGreaterThan(540);
    await play.click();
    const stopped = await time.inputValue();
    await a11y.check(LONG_ENOUGH);
    await expect(time).toHaveValue(stopped);

    await play.click();
    // The rider takes over.
    await rainMap.do.goTo('23:15');
    await expect(play).toHaveAccessibleName(english['rain.play']);
    await play.click();
    await expect(time).toHaveValue('1425');
    await expect(play).toHaveAccessibleName(english['rain.play']);
    await play.click();
    // Again from midnight.
    await expect.poll(() => minuteOf(time)).toBeLessThan(540);
    await expect.poll(() => minuteOf(time)).toBeGreaterThan(0);
  });

  weatherTest('waits for the next picture', async ({ on, page }) => {
    let letThrough = () => {};
    const held = new Promise<void>((resolve) => (letThrough = resolve));
    await page.route(PICTURES, async (route) => {
      // From 10:00 to 11:00 in Paris.
      if (route.request().url().includes('time=2090-06-02T09')) await held;
      await route.fallback();
    });
    await openTrip(page, { on, trip: WEEKEND });
    const { a11y, rainMap, trip } = on(page);
    const { play, status, text, time } = rainMap.locators;
    await trip.dayHead(FIRST_DAY).click();
    await rainMap.locators.button.click();
    await expect(status).toHaveText('Loading pictures: 23 of 24');
    await play.click();
    await expect(time).toHaveValue('585');
    await a11y.check(LONG_ENOUGH);
    await expect(time).toHaveValue('585');
    letThrough();
    await expect.poll(() => minuteOf(time)).toBeGreaterThan(600);
    await expect(text).toHaveText(english['rain.dryHere']);
    await expect(status).toHaveText('');
  });

  weatherTest.describe('with reduced motion', () => {
    weatherTest.use({ contextOptions: { reducedMotion: 'reduce' } });

    weatherTest('is left to the slider', async ({ on, page }) => {
      await openRainMap(page, { on });
      const { play, rider, time } = on(page).rainMap.locators;
      await expect(play).toBeHidden();
      await time.press('ArrowRight');
      await expect(rider).toHaveText('You at 09:15');
    });
  });

  weatherTest('stops when motion is to be reduced', async ({ on, page }) => {
    await openRainMap(page, { on });
    const { a11y, rainMap } = on(page);
    const { play, time } = rainMap.locators;
    await play.click();
    await expect.poll(() => minuteOf(time)).toBeGreaterThan(540);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(play).toBeHidden();
    const stopped = await time.inputValue();
    await a11y.check(LONG_ENOUGH);
    await expect(time).toHaveValue(stopped);
  });
});

weatherTest.describe('pictures', () => {
  weatherTest('that are missing leave the others as they are', async ({ on, page }) => {
    await page.route(PICTURES, (route) =>
      route.request().url().includes('time=2090-06-02T09')
        ? route.fulfill({ contentType: 'text/xml', body: '<ServiceExceptionReport/>' })
        : route.fallback(),
    );
    await openRainMap(page, { on });
    const { rainMap } = on(page);
    const { picture, status, text, time } = rainMap.locators;
    await expect(status).toHaveText('');
    await rainMap.do.goTo('10:15');
    await expect(text).toHaveText('No picture for 10:15.');
    await expect(time).toHaveAttribute('aria-valuetext', '10:15, No picture for 10:15.');
    await expect(picture).toHaveCount(0);
    await rainMap.do.goTo('11:00');
    await expect(text).toHaveText(english['rain.dryHere']);
    await expect(picture).toBeVisible();
  });

  weatherTest(
    'are not asked for again and again in an outage',
    async ({ on, page, weatherApi }) => {
      weatherApi.rain.breakDown();
      await openRainMap(page, { on });
      const { map, rainMap } = on(page);
      const { status, text, time } = rainMap.locators;
      await expect(status).toHaveText(english['rain.unavailable']);
      await expect(text).toHaveText('');
      await expect(time).toHaveAttribute('aria-valuetext', '09:00');
      expect(weatherApi.rain.asked().length).toBeLessThanOrEqual(4);

      weatherApi.rain.repair();
      await map.do.zoomOut(1);
      await expect(status).toHaveText('');
      await expect(text).toHaveText(english['rain.dryHere']);
    },
  );

  weatherTest('of another size say nothing', async ({ on, page, weatherApi }) => {
    // Half as large, all of it dry.
    await page.route(PICTURES, async (route) => {
      const url = new URL(route.request().url());
      for (const side of ['width', 'height']) {
        url.searchParams.set(side, String(Math.round(Number(url.searchParams.get(side)) / 2)));
      }
      const headers = { 'Access-Control-Allow-Origin': '*' };
      await route.fulfill({ headers, ...weatherApi.rain.answer(url.href) });
    });
    await openRainMap(page, { on });
    const { status, text } = on(page).rainMap.locators;
    await expect(status).toHaveText(english['rain.unavailable']);
    await expect(text).toHaveText('');
  });

  weatherTest('get coarser with the days', async ({ on, page, weatherApi }) => {
    weatherApi.show(rainBetween({ from: 11, to: 12 }));
    await openRainMap(page, { on, day: 3 });
    const { rainMap } = on(page);
    const { text } = rainMap.locators;
    const layers = () => new Set(weatherApi.rain.asked().map(({ layer }) => layer));
    // The first hours of the day are still within the finer ones.
    expect(layers()).toEqual(new Set([THREE_HOURS, HOURLY]));
    // The picture from 11:00 to 14:00; in Paris the steps are two hours late.
    await rainMap.do.goTo('13:30');
    await expect(text).toHaveText(/ Coarse: one picture for 3 hours$/);
    await expect(text).toHaveText(/^(You ride in the rain|It looks wet)/);
    await rainMap.do.close();

    await weatherApi.setClock('2090-05-28T08:00:00+02:00');
    await rainMap.do.open();
    expect(layers()).toEqual(new Set([THREE_HOURS, HOURLY, GLOBAL]));
  });

  weatherTest('of the next hours come from the radar', async ({ on, page, weatherApi }) => {
    await weatherApi.setClock('2090-06-02T10:20:00+02:00');
    weatherApi.show(rainBetween({ from: 10, to: 11, date: '2090-06-02' }));
    // The trip runs, so it opens on today, which the map shows.
    await openTrip(page, { on, trip: WEEKEND });
    const { map, rainMap } = on(page);
    await map.do.settle();
    await rainMap.do.open();
    const { text, time } = rainMap.locators;
    // Now, as the rider is on the way.
    await expect(time).toHaveValue('615');
    await expect(text).toHaveText(/^You ride in the rain/);
    const radar = weatherApi.rain.asked().filter(({ layer }) => layer === RADAR);
    expect(radar).toHaveLength(8);
    await rainMap.do.goTo('11:30');
    await expect(text).toHaveText(english['rain.dryHere']);
  });
});

weatherTest.describe('another section of the map', () => {
  weatherTest('is asked for once moving is over', async ({ on, page, weatherApi }) => {
    await openRainMap(page, { on });
    const { a11y, map, rainMap } = on(page);
    const asked = () => weatherApi.rain.asked().length;
    const drag = async (byX: number) => {
      const { x, y, width } = await boxOf(map());
      await page.mouse.move(x + width / 2 + 200, y + 200);
      await page.mouse.down();
      await page.mouse.move(x + width / 2 + 200 + byX, y + 200, { steps: 8 });
      await page.mouse.up();
      await map.do.settle();
    };
    // Within the margin of the pictures there are.
    await drag(-60);
    await a11y.check(LONG_ENOUGH);
    expect(asked()).toBe(HOURS);
    await drag(-400);
    await expect.poll(asked).toBe(2 * HOURS);
    // The rider is out of it now, but what the first one had is still known.
    await drag(-400);
    await expect.poll(asked).toBe(3 * HOURS);
    await expect(rainMap.locators.text).toHaveText(english['rain.dryHere']);
  });
});

weatherTest.describe('another day', () => {
  weatherTest('ends it, and so does leaving the trip', async ({ on, page, weatherApi }) => {
    await openRainMap(page, { on });
    const { a11y, rainMap, trip } = on(page);
    const { button, picture, rider } = rainMap.locators;
    await trip.dayHead(2).click();
    await expect(rainMap()).toBeHidden();
    await expect(rider).toHaveCount(0);
    await expect(picture).toHaveCount(0);
    await expect(button).toHaveAttribute('aria-pressed', 'false');

    await rainMap.do.open();
    await expect(rider).toHaveCount(1);
    const asked = weatherApi.rain.asked().length;
    await trip.do.close();
    await expect(rainMap()).toBeHidden();
    await expect(button).toBeHidden();
    await expect(rider).toHaveCount(0);
    await a11y.check(LONG_ENOUGH);
    expect(weatherApi.rain.asked()).toHaveLength(asked);
  });

  for (const { why, trip } of [
    { why: 'too far ahead', trip: FOUR_WEEKS },
    { why: 'without a date', trip: TWELVE_DAYS },
  ]) {
    weatherTest(`has no button ${why}`, async ({ on, page }) => {
      await openTrip(page, { on, trip });
      await on(page).trip.dayHead(1).click();
      await expect(on(page).tripDay(1).locators.head).toHaveAttribute('aria-expanded', 'true');
      await on(page).map.do.settle();
      await expect(on(page).rainMap.locators.button).toBeHidden();
    });
  }

  weatherTest('that is over has none', async ({ on, page, weatherApi }) => {
    await weatherApi.setClock('2090-06-03T08:00:00+02:00');
    await openTrip(page, { on, trip: WEEKEND });
    await on(page).today.do.showPlan();
    await on(page).trip.dayHead(1).click();
    // The map comes to no rest, as its movement goes by the clock that stands still.
    await expect(on(page).tripDay(1).locators.head).toHaveAttribute('aria-expanded', 'true');
    await expect(on(page).rainMap.locators.button).toBeHidden();
    await on(page).trip.dayHead(2).click();
    await expect(on(page).rainMap.locators.button).toBeVisible();
  });

  weatherTest('ends it also when the dates move', async ({ on, page }) => {
    await openRainMap(page, { on });
    await on(page).trip.locators.buttons.later.click();
    await expect(on(page).rainMap()).toBeHidden();
    await expect(on(page).rainMap.locators.button).toBeVisible();
  });
});

weatherTest('another hour to leave at moves the rider', async ({ on, page, weatherApi }) => {
  await openRainMap(page, { on });
  const { rainMap } = on(page);
  const { rider } = rainMap.locators;
  await rainMap.do.goTo('11:00');
  const before = await boxOf(rider);
  const { departAt } = on(page).tripDay(FIRST_DAY).locators;
  await departAt.fill('11:00');
  await departAt.blur();
  await expect.poll(async () => (await boxOf(rider)).y).toBeLessThan(before.y - 50);
  await expect(rainMap()).toBeVisible();
  expect(weatherApi.rain.asked()).toHaveLength(HOURS);
});

weatherTest.describe('on a map lower than its controls', () => {
  weatherTest.use({ viewport: { width: 360, height: 225 } });

  weatherTest('all of them stay in reach', async ({ on, page }) => {
    await openRainMap(page, { on });
    const { map, rainMap } = on(page);
    expect((await boxOf(rainMap())).y).toBeGreaterThanOrEqual((await boxOf(map())).y);
    await rainMap.locators.close.click();
    await expect(rainMap()).toBeHidden();
  });
});

// The credit takes a second line where there is no room for it, and a low map grows until the line is seen.
for (const { width, height, tallest, grows } of [
  { width: 390, height: 844, tallest: 88, grows: 0 },
  { width: 360, height: 640, tallest: 88, grows: 94 },
  { width: 320, height: 700, tallest: 104, grows: 34 },
]) {
  weatherTest.describe(`on a phone, ${width} pixels wide`, () => {
    weatherTest.use({ viewport: { width, height }, hasTouch: true, locale: 'fr-FR' });

    weatherTest('fits below the line, and into the page', async ({ on, page, weatherApi }) => {
      await openTrip(page, { on, trip: WEEKEND });
      const { a11y, map, rainMap, trip, tripMap } = on(page);
      await trip.dayHead(FIRST_DAY).tap();
      // A map that is only moved, not zoomed, waits for the clock.
      await weatherApi.setClock('2090-06-01T08:00:01+02:00');
      await map.do.settle();
      await rainMap.locators.button.scrollIntoViewIfNeeded();
      const scrolled = await page.evaluate(() => window.scrollY);
      const tall = await page.evaluate(() => document.documentElement.scrollHeight);
      await rainMap.locators.button.tap();
      await rainMap.do.settle();
      const { close, play, rider, time } = rainMap.locators;
      const controls = await boxOf(rainMap());
      expect(controls.height).toBeLessThanOrEqual(tallest);
      for (const control of [play, close, rainMap.locators.button]) {
        const box = await boxOf(control);
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      }
      expect((await boxOf(time)).height).toBeGreaterThanOrEqual(44);
      expect(await tapHeightOf(rainMap.locators.credit)).toBeGreaterThanOrEqual(44);
      expect(controls.x).toBeGreaterThanOrEqual(0);
      expect(controls.x + controls.width).toBeLessThanOrEqual(width);
      const hotel = await boxOf(tripMap.locators.hotels.first());
      expect(hotel.y + hotel.height).toBeLessThanOrEqual(controls.y);
      expect((await boxOf(rider)).y).toBeGreaterThan((await boxOf(map())).y);
      expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(tall + grows);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await a11y.check('the rain map on a phone');
    });
  });
}
