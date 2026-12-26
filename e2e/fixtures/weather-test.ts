// The static suite on a day of June 2090, the day before the mocks' trips begin, with the weather, rain
// pictures and closed roads a spec wants. The clock stands still unless a spec turns it.
import type { Page, Route } from '@playwright/test';
import { json, staticTest } from './api-mocks';
import { createClosureApi } from './closure-api';
import { createRainApi } from './rain-pictures';
import { createForecastApi, type Weather } from './weather-api';

/** 08:00 in Paris; the mocks' trips begin on the next day or, the four weeks, on 12 June. */
const NOW = '2090-06-01T08:00:00+02:00';
const ANYWHERE = { 'Access-Control-Allow-Origin': '*' };

interface WeatherApi {
  /** The same weather in the forecast and in the pictures. */
  show(weather: Weather): void;
  /** Sets the clock, as '2090-06-01T10:30:00+02:00'; what runs on timers goes on by itself. */
  setClock(time: string): Promise<void>;
  forecast: ReturnType<typeof createForecastApi>;
  rain: ReturnType<typeof createRainApi>;
  closures: ReturnType<typeof createClosureApi>;
}

/** Nothing that says who the rider is may go to a stranger. */
async function refuseIdentity(route: Route) {
  const headers = await route.request().allHeaders();
  const told = ['authorization', 'cookie'].filter((name) => name in headers);
  if (told.length > 0)
    throw new Error(`The app sent ${told.join(' and ')} to ${route.request().url()}`);
}

/** Open-Meteo, for either suite. */
export async function mockForecast(page: Page, forecast: ReturnType<typeof createForecastApi>) {
  await page.route('https://api.open-meteo.com/v1/forecast?**', async (route) => {
    await refuseIdentity(route);
    const { status, body } = forecast.answer(route.request().url());
    await route.fulfill({ status, headers: ANYWHERE, json: body });
  });
}

async function mockServices(page: Page, { forecast, rain, closures }: WeatherApi) {
  await mockForecast(page, forecast);
  await page.route('https://maps.dwd.de/geoserver/dwd/wms?**', async (route) => {
    await refuseIdentity(route);
    await route.fulfill({ headers: ANYWHERE, ...rain.answer(route.request().url()) });
  });
  await page.route('**/api/v1/collections/*/closures', (route) => {
    const request = route.request();
    const tripId = new URL(request.url()).pathname.split('/').at(-2) ?? '';
    return json(route, closures.answer(tripId, request.postDataJSON() as { dayId: string }));
  });
}

export const weatherTest = staticTest.extend<{ weatherApi: WeatherApi }>({
  timezoneId: 'Europe/Paris',
  weatherApi: [
    async ({ page, collectionApi }, use) => {
      let nowMs = Date.parse(NOW);
      const forecast = createForecastApi({ today: NOW.slice(0, 10) });
      const rain = createRainApi({ nowMs: () => nowMs });
      const api: WeatherApi = {
        show(weather) {
          forecast.show(weather);
          rain.show(weather);
        },
        async setClock(time) {
          nowMs = Date.parse(time);
          await page.clock.setFixedTime(nowMs);
        },
        forecast,
        rain,
        closures: createClosureApi({ trips: collectionApi.storedTrips }),
      };
      await api.setClock(NOW);
      await mockServices(page, api);
      await use(api);
    },
    { auto: true },
  ],
});
