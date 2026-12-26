import type { Page } from '@playwright/test';
import { expect, staticTest } from '../fixtures/api-mocks';
import { NO_WAY_ROUND, PASS_CLOSED } from '../fixtures/closure-api';
import { accountWith } from '../fixtures/trip-journeys';
import { OVER_A_PASS } from '../fixtures/trips';
import { FROST, STORM, missingFrom, rainBetween } from '../fixtures/weather-api';
import { weatherTest } from '../fixtures/weather-test';

const FORECAST_URL = `https://api.open-meteo.com/v1/forecast?${new URLSearchParams({
  ...{ latitude: '48.08,47.9', longitude: '7.36,7.1', timezone: 'auto', forecast_days: '16' },
  hourly:
    'temperature_2m,apparent_temperature,precipitation,precipitation_probability,weather_code,' +
    'wind_gusts_10m,visibility,is_day',
}).toString()}`;

/** Around Colmar, by the end of the hour it sums up. */
const pictureUrl = (time: string) =>
  `https://maps.dwd.de/geoserver/dwd/wms?${new URLSearchParams({
    ...{ service: 'WMS', version: '1.3.0', request: 'GetMap', styles: '', crs: 'EPSG:3857' },
    ...{ layers: 'dwd:Icon-eu_reg00625_fd_sl_TOTPREC01H', format: 'image/png' },
    ...{ bbox: '667917,6026906,1057538,6524000', width: '256', height: '320' },
    ...{ transparent: 'true', time },
  }).toString()}`;

/** What the first place has at 16:00 on the second day. */
const secondAfternoon = (page: Page) =>
  page.evaluate(async (url) => {
    const response = await fetch(url, { credentials: 'omit' });
    const [{ hourly }] = (await response.json()) as { hourly: Record<string, unknown[]> }[];
    const index = hourly.time.indexOf('2090-06-02T16:00');
    return ['temperature_2m', 'weather_code', 'wind_gusts_10m'].map(
      (field) => hourly[field][index],
    );
  }, FORECAST_URL);

/** The first pixel as the rain map reads it, or that there is no picture. */
const firstPixelOf = (page: Page, url: string) =>
  page.evaluate(async (src) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = src;
    try {
      await image.decode();
    } catch {
      return 'no picture';
    }
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const drawing = canvas.getContext('2d');
    drawing?.drawImage(image, 0, 0);
    return [...(drawing?.getImageData(0, 0, 1, 1).data ?? [])].join(',');
  }, url);

weatherTest.describe('the page may ask the weather services', () => {
  weatherTest('for the forecast of several places', async ({ page, weatherApi }) => {
    weatherApi.show(rainBetween({ from: 11, to: 12 }));
    await page.goto('/');

    const wetHour = await page.evaluate(async (url) => {
      const response = await fetch(url, { credentials: 'omit' });
      const [, second] = (await response.json()) as { hourly: Record<string, unknown[]> }[];
      const index = second.hourly.precipitation.findIndex((millimetres) => millimetres !== 0);
      return second.hourly.time[index];
    }, FORECAST_URL);

    expect(wetHour).toBe('2090-06-01T12:00');
    expect(weatherApi.forecast.asked()).toEqual([
      [
        { lat: 48.08, lon: 7.36 },
        { lat: 47.9, lon: 7.1 },
      ],
    ]);
  });

  weatherTest('and gets the weather that a test wants', async ({ page, weatherApi }) => {
    await page.goto('/');

    weatherApi.show(STORM);
    expect(await secondAfternoon(page)).toEqual([23.8, 95, 78]);
    weatherApi.show(FROST);
    expect(await secondAfternoon(page)).toEqual([2, 1, 18]);
    weatherApi.show(missingFrom('2090-06-02'));
    expect(await secondAfternoon(page)).toEqual([null, null, null]);
  });

  weatherTest('for pictures of the rain, and read them', async ({ page, weatherApi }) => {
    weatherApi.show(rainBetween({ from: 11, to: 12 }));
    await page.goto('/');

    expect(await firstPixelOf(page, pictureUrl('2090-06-02T10:00:00.000Z'))).toBe(
      '192,192,192,255',
    );
    expect(await firstPixelOf(page, pictureUrl('2090-06-02T11:00:00.000Z'))).toMatch(/,0$/);
    expect(await firstPixelOf(page, pictureUrl('2090-06-02T10:30:00.000Z'))).toBe('no picture');
  });

  weatherTest('on a day that never changes', async ({ page }) => {
    await page.goto('/');

    const clock = () => page.evaluate(() => new Date().toString().slice(0, 21));
    expect(await clock()).toBe('Thu Jun 01 2090 08:00');
  });
});

weatherTest.describe('closed roads', () => {
  weatherTest.use({ mockAccount: accountWith(OVER_A_PASS) });

  for (const closure of [PASS_CLOSED, NO_WAY_ROUND]) {
    weatherTest(
      `have ${closure === PASS_CLOSED ? 'a' : 'no'} way round`,
      async ({ page, weatherApi }) => {
        const [{ id: dayId }] = OVER_A_PASS.days;
        weatherApi.closures.show(closure);
        await page.goto('/');

        const answer = await page.evaluate(
          async ({ url, body }) => (await fetch(url, { method: 'POST', body })).json() as unknown,
          {
            url: `/api/v1/collections/${OVER_A_PASS.id}/closures`,
            body: JSON.stringify({ dayId }),
          },
        );

        expect(answer).toEqual(closure);
        expect(weatherApi.closures.asked()).toEqual([dayId]);
      },
    );
  }
});

// Expected to fail: what stops the request is what is tested here.
staticTest.describe('a request to a real service fails the test', () => {
  // The failed request itself is a console error, which would fail the test as well.
  staticTest.use({ allowedConsoleErrors: { matching: [/ERR_FAILED/] } });

  staticTest.fail('at Open-Meteo', async ({ page }) => {
    await page.goto('/');
    const outcome = await page.evaluate(
      (url) => fetch(url).then(String, () => 'stopped'),
      FORECAST_URL,
    );
    expect(outcome).toBe('stopped');
  });

  staticTest.fail('at the Deutscher Wetterdienst', async ({ page }) => {
    await page.goto('/');
    expect(await firstPixelOf(page, pictureUrl('2026-12-26T12:00:00.000Z'))).toBe('no picture');
  });
});
