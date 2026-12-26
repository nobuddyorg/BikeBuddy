// The static suite on the morning of the weekend's second day (trips.ts), with the service worker that
// opens the page without a network, a phone that knows where it is, and other apps that are only noted down.
import { createNetwork, type Network } from './network';
import { weatherTest } from './weather-test';

/** 08:00 at the hotel in Wissembourg. */
const MORNING = '2090-06-03T08:00:00+02:00';
/** On the way to the first stop of day 2. */
const ON_THE_ROAD = { latitude: 48.88, longitude: 7.64, accuracy: 12 };

const MAP_APPS = /^https:\/\/((www|maps)\.google\.com\/maps|maps\.google\.com|maps\.apple\.com)\b/;

export const roadTest = weatherTest.extend<{
  network: Network;
  /** The addresses the page opened in Google Maps and Apple Maps, neither of which is reached. */
  openedMaps: string[];
  onTheRoad: void;
}>({
  serviceWorkers: 'allow',
  geolocation: ON_THE_ROAD,
  permissions: ['geolocation'],
  network: async ({ page }, use) => {
    await use(createNetwork(page));
  },
  openedMaps: [
    async ({ page }, use) => {
      const opened: string[] = [];
      await page.context().route(MAP_APPS, (route) => {
        opened.push(route.request().url());
        return route.fulfill({ contentType: 'text/html', body: '<title>Maps</title>' });
      });
      await use(opened);
    },
    { auto: true },
  ],
  onTheRoad: [
    async ({ weatherApi }, use) => {
      await weatherApi.setClock(MORNING);
      await use();
    },
    { auto: true },
  ],
});
