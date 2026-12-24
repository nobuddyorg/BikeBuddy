import { readFileSync } from 'node:fs';
import type { Page, Route } from '@playwright/test';
import {
  expect,
  mockPhoto,
  mockTour,
  PLANNED_ROUTE,
  ROUTE_NOT_FOUND,
  staticTest,
} from '../fixtures/api-mocks';
import { listItem } from '../fixtures/api-responses';
import { boxOf } from '../geometry';

const PLAN_URL = '**/api/v1/routes/plan';
// Beyond the 600 ms the planner waits for further changes.
const PAST_PLAN_DELAY_MS = 1000;
const TOUR_ID = '11111111-1111-4111-8111-111111111111';

// Clear of Leaflet's zoom control and far enough apart that no tap lands on another stop's pin.
const START = { x: 0.3, y: 0.3 };
const VIA = { x: 0.5, y: 0.7 };
const DESTINATION = { x: 0.7, y: 0.4 };

interface Wish {
  stops: { lat: number; lon: number }[];
  motorwayKm: number;
  curvy: boolean;
  roundTrip: boolean;
}

const messagesIn = (language: string) =>
  JSON.parse(
    readFileSync(new URL(`../../frontend/src/locales/${language}.json`, import.meta.url), 'utf8'),
  ) as Record<string, string>;
const german = messagesIn('de');
const english = messagesIn('en');

const answer = (route: Route, { status = 200, body }: { status?: number; body: unknown }) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

/** Every wish the page sends to the API, in order. */
function sentWishes(page: Page): Wish[] {
  const wishes: Wish[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/api/v1/routes/plan')) wishes.push(request.postDataJSON() as Wish);
  });
  return wishes;
}

/** Holds back whatever awaits `opened` until `open` is called. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, opened };
}

type On = Parameters<Parameters<typeof staticTest>[2]>[0]['on'];

async function openPlanner(page: Page, on: On) {
  await page.goto('/');
  await on(page).planner.do.open();
}

async function planRoute(page: Page, on: On) {
  await openPlanner(page, on);
  await on(page).planner.do.tapMap(START);
  await on(page).planner.do.tapMap(DESTINATION);
  await expect(on(page).planner.locators.result.root).toBeVisible();
}

staticTest.describe('planning a route', () => {
  staticTest('two taps on the map show the route and what it takes', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openPlanner(page, on);
    await expect(locators.title).toBeFocused();
    await expect(locators.buttons.downloadGpx).toBeDisabled();
    await on(page).a11y.check('empty route planner');

    await on(page).planner.do.tapMap(START);
    await expect(locators.stops).toContainText(['Start']);
    await expect(locators.busy).toBeHidden();

    await on(page).planner.do.tapMap(DESTINATION);
    await expect(locators.stops).toContainText(['Start', 'Destination']);
    await expect(locators.busy).toBeVisible();

    await expect(locators.result.distance).toHaveText('86 km');
    await expect(locators.result.duration).toHaveText('1 hr 35 mins');
    await expect(locators.result.motorway).toHaveText('8.2 km');
    await expect(locators.result.overLimit).toBeHidden();
    await expect(locators.busy).toBeHidden();
    await expect(on(page).map()).toHaveAttribute(
      'data-planned-points',
      String(PLANNED_ROUTE.points.length),
    );
    await on(page).a11y.check('route planner with a route');
  });

  staticTest('asks for the stops, the motorway limit and curvy roads', async ({ on, page }) => {
    const wishes = sentWishes(page);
    await planRoute(page, on);

    expect(wishes).toHaveLength(1);
    const [{ stops, ...preferences }] = wishes;
    expect(preferences).toEqual({ motorwayKm: 20, curvy: true, roundTrip: false });
    expect(stops).toHaveLength(2);
    // The destination was tapped to the right of the start and below it.
    expect(stops[1].lon).toBeGreaterThan(stops[0].lon);
    expect(stops[1].lat).toBeLessThan(stops[0].lat);

    await on(page).planner.do.limitMotorway(45);
    await expect(on(page).planner.locators.motorwayLimitLabel).toHaveText('45 km');
    await expect
      .poll(() => wishes.at(-1))
      .toEqual({ stops, motorwayKm: 45, curvy: true, roundTrip: false });

    await on(page).planner.do.allowAnyRoad();
    await expect
      .poll(() => wishes.at(-1))
      .toEqual({ stops, motorwayKm: 45, curvy: false, roundTrip: false });
  });

  staticTest('says when no route has as little motorway as asked for', async ({ on, page }) => {
    await page.route(PLAN_URL, (route) =>
      answer(route, { body: { ...PLANNED_ROUTE, withinMotorwayLimit: false } }),
    );

    await planRoute(page, on);

    const { result } = on(page).planner.locators;
    await expect(result.overLimit).toBeVisible();
    await expect(result.overLimit).toHaveText('No route with less motorway was found.');
    await expect(result.motorway).toHaveText('8.2 km');
  });

  staticTest('downloads the route as a GPX track', async ({ on, page }) => {
    await planRoute(page, on);
    const downloadPromise = page.waitForEvent('download');

    await on(page).planner.do.downloadGpx();

    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('bikebuddy-route.gpx');
    expect(readFileSync(await download.path(), 'utf8')).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<gpx version="1.1" creator="BikeBuddy" xmlns="http://www.topografix.com/GPX/1/1">',
        '<trk><name>Planned route</name><trkseg>',
        ...PLANNED_ROUTE.points.map(([lat, lon]) => `<trkpt lat="${lat}" lon="${lon}"/>`),
        '</trkseg></trk>',
        '</gpx>',
      ].join('\n'),
    );
  });

  staticTest('asks one wish at a time and shows only the newest', async ({ on, page }) => {
    await page.clock.install();
    const firstAnswer = gate();
    const wishes = sentWishes(page);
    let unanswered = 0;
    let mostUnanswered = 0;
    await page.route(PLAN_URL, async (route) => {
      unanswered += 1;
      mostUnanswered = Math.max(mostUnanswered, unanswered);
      const { stops } = route.request().postDataJSON() as Wish;
      if (stops.length === 2) await firstAnswer.opened;
      unanswered -= 1;
      await answer(route, { body: { ...PLANNED_ROUTE, distanceKm: stops.length * 100 } });
    });
    const { locators } = on(page).planner;
    await openPlanner(page, on);
    await on(page).planner.do.tapMap(START);
    await on(page).planner.do.tapMap(DESTINATION);
    await expect.poll(() => wishes).toHaveLength(1);

    // Each change waits out the planner's delay, yet neither is sent while the first is unanswered.
    await on(page).planner.do.tapMap(VIA);
    await page.clock.runFor(PAST_PLAN_DELAY_MS);
    await on(page).planner.do.addMapCentre();
    await page.clock.runFor(PAST_PLAN_DELAY_MS);
    const lateResponse = page.waitForResponse(PLAN_URL);
    firstAnswer.open();
    await (await lateResponse).finished();
    await expect(locators.busy).toBeVisible();
    await expect(locators.result.root).toBeHidden();

    await expect(locators.result.distance).toHaveText('400 km');
    expect(wishes.map(({ stops }) => stops.length)).toEqual([2, 4]);
    expect(mostUnanswered).toBe(1);
  });
});

staticTest.describe('the stops', () => {
  staticTest('are reordered, dragged and removed', async ({ on, page }) => {
    const wishes = sentWishes(page);
    const { locators } = on(page).planner;
    await openPlanner(page, on);
    await on(page).planner.do.tapMap(START);
    await on(page).planner.do.tapMap(VIA);
    await on(page).planner.do.tapMap(DESTINATION);
    await expect(locators.stops).toContainText(['Start', 'Stop 2', 'Destination']);
    await expect(locators.pins).toHaveText(['1', '2', '3']);
    // The rows move and remove stops for the keyboard; a pin would be a tab stop without a use.
    await expect(locators.pins.first()).not.toHaveAttribute('tabindex');
    await expect.poll(() => wishes.at(-1)?.stops).toHaveLength(3);
    const [start, via, destination] = wishes.at(-1)?.stops ?? [];

    await on(page).planner.do.moveStopUp(2);
    await expect.poll(() => wishes.at(-1)?.stops).toEqual([start, destination, via]);
    await expect(locators.title).toBeFocused();

    await on(page).planner.do.dragPin({ index: 0, dx: 80, dy: 60 });
    // Up on the map is north: dragged down and to the right, the start moves south-east.
    await expect.poll(() => wishes.at(-1)?.stops[0].lat).toBeLessThan(start.lat);
    const dragged = wishes.at(-1)?.stops ?? [];
    expect(dragged[0].lon).toBeGreaterThan(start.lon);
    expect(dragged.slice(1)).toEqual([destination, via]);

    await on(page).planner.do.removeStop(1);
    await expect.poll(() => wishes.at(-1)?.stops).toEqual([dragged[0], via]);
    await expect(locators.stops).toContainText(['Start', 'Destination']);
    await expect(locators.pins).toHaveCount(2);
  });

  staticTest('in between leave the curves to the rider', async ({ on, page }) => {
    const wishes = sentWishes(page);
    const { locators } = on(page).planner;
    await planRoute(page, on);

    await on(page).planner.do.tapMap(VIA);

    await expect(locators.curvy).toBeDisabled();
    await expect(locators.curvyHint).toBeVisible();
    await expect.poll(() => wishes.at(-1)?.stops).toHaveLength(3);
    expect(wishes.at(-1)?.curvy).toBe(false);

    await on(page).planner.do.removeStop(2);

    await expect(locators.curvy).toBeEnabled();
    await expect(locators.curvyHint).toBeHidden();
    await expect.poll(() => wishes.at(-1)?.stops).toHaveLength(2);
    expect(wishes.at(-1)?.curvy).toBe(true);
  });

  staticTest('are added at the map centre and cleared', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await planRoute(page, on);

    await on(page).planner.do.addMapCentre();
    await expect(locators.stops).toHaveCount(3);
    const map = await boxOf(on(page).map());
    const pin = await boxOf(locators.pins.nth(2));
    expect(Math.abs(pin.x + pin.width / 2 - (map.x + map.width / 2))).toBeLessThanOrEqual(1);
    expect(Math.abs(pin.y + pin.height / 2 - (map.y + map.height / 2))).toBeLessThanOrEqual(1);

    await on(page).planner.do.clearStops();
    await expect(locators.stops).toHaveCount(0);
    await expect(locators.pins).toHaveCount(0);
    await expect(locators.result.root).toBeHidden();
    await expect(locators.busy).toBeHidden();
    await expect(locators.buttons.clearStops).toBeDisabled();
    await expect(on(page).map()).toHaveAttribute('data-planned-points', '0');
  });

  staticTest('end at ten', async ({ on, page }) => {
    const wishes = sentWishes(page);
    const { locators } = on(page).planner;
    await openPlanner(page, on);
    const tenSpots = [0.3, 0.7].flatMap((y) => [0.15, 0.3, 0.45, 0.6, 0.75].map((x) => ({ x, y })));
    for (const spot of tenSpots.slice(0, 9)) await on(page).planner.do.tapMap(spot);
    await expect(locators.stops).toHaveCount(9);
    await expect(locators.fullNotice).toBeHidden();
    await on(page).planner.do.tapMap(tenSpots[9]);
    await expect(locators.stops).toHaveCount(10);
    await expect(locators.fullNotice).toBeVisible();
    await expect(locators.buttons.addMapCentre).toBeDisabled();

    await on(page).planner.do.tapMap({ x: 0.5, y: 0.5 });

    await expect(locators.result.root).toBeVisible();
    await expect(locators.stops).toHaveCount(10);
    expect(wishes.at(-1)?.stops).toHaveLength(10);

    await on(page).planner.do.removeStop(0);
    await expect(locators.fullNotice).toBeHidden();
    await expect(locators.buttons.addMapCentre).toBeEnabled();
  });
});

staticTest.describe('a round trip', () => {
  staticTest('has no destination and is planned anew', async ({ on, page }) => {
    const wishes = sentWishes(page);
    const { locators } = on(page).planner;
    await planRoute(page, on);
    const { stops } = wishes[0];
    await expect(locators.roundTrip).not.toBeChecked();

    await on(page).planner.do.makeRoundTrip();

    await expect(locators.stops).toContainText(['Start', 'Stop 2']);
    await expect(locators.result.root).toBeHidden();
    await expect(locators.curvy).toBeEnabled();
    await expect
      .poll(() => wishes.at(-1))
      .toEqual({ stops, motorwayKm: 20, curvy: true, roundTrip: true });
    await expect(locators.result.root).toBeVisible();
    await on(page).a11y.check('route planner with a round trip');
  });

  staticTest('with a third stop leaves the curves to the rider too', async ({ on, page }) => {
    const wishes = sentWishes(page);
    const { locators } = on(page).planner;
    await planRoute(page, on);
    await on(page).planner.do.tapMap(VIA);

    await on(page).planner.do.makeRoundTrip();

    await expect(locators.stops).toContainText(['Start', 'Stop 2', 'Stop 3']);
    await expect(locators.curvy).toBeDisabled();
    await expect(locators.curvyHint).toBeVisible();
    await expect.poll(() => wishes.at(-1)?.roundTrip).toBe(true);
    expect(wishes.at(-1)?.stops).toHaveLength(3);
    expect(wishes.at(-1)?.curvy).toBe(false);
  });
});

staticTest.describe('an API error', () => {
  staticTest.use({
    locale: 'de-DE',
    allowedConsoleErrors: { matching: [/status of (400|429|503) .*\/routes\/plan/] },
  });

  for (const { key, status } of [
    { key: ROUTE_NOT_FOUND.error, status: 400 },
    { key: 'errors.routeRateLimited', status: 429 },
    { key: 'errors.routingUnavailable', status: 503 },
  ]) {
    staticTest(`shows ${key} translated`, async ({ on, page }) => {
      await page.route(PLAN_URL, (route) => answer(route, { status, body: { error: key } }));
      const { locators } = on(page).planner;
      await openPlanner(page, on);

      await on(page).planner.do.tapMap(START);
      await on(page).planner.do.tapMap(DESTINATION);

      await expect(locators.error).toHaveText(german[key]);
      await expect(locators.result.root).toBeHidden();
      await expect(locators.busy).toBeHidden();
      await expect(locators.buttons.downloadGpx).toBeDisabled();
    });
  }

  staticTest('is gone once a changed wish finds a route', async ({ on, page }) => {
    const refuse = (route: Route) => answer(route, { status: 400, body: ROUTE_NOT_FOUND });
    await page.route(PLAN_URL, refuse);
    const { locators } = on(page).planner;
    await openPlanner(page, on);
    await on(page).planner.do.tapMap(START);
    await on(page).planner.do.tapMap(DESTINATION);
    await expect(locators.error).toBeVisible();
    await on(page).a11y.check('route planner with an error');
    await page.unroute(PLAN_URL, refuse);

    await on(page).planner.do.dragPin({ index: 1, dx: 30, dy: 30 });

    await expect(locators.result.root).toBeVisible();
    await expect(locators.error).toBeHidden();
    await expect(locators.buttons.retry).toBeHidden();
  });

  staticTest('offers to try the same wish again', async ({ on, page }) => {
    const wishes = sentWishes(page);
    const refuse = (route: Route) =>
      answer(route, { status: 503, body: { error: 'errors.routingUnavailable' } });
    await page.route(PLAN_URL, refuse);
    const { locators } = on(page).planner;
    await openPlanner(page, on);
    await expect(locators.buttons.retry).toBeHidden();
    await on(page).planner.do.tapMap(START);
    await on(page).planner.do.tapMap(DESTINATION);
    await expect(locators.buttons.retry).toBeVisible();
    await expect(locators.buttons.retry).toHaveText(german['sidebar.retry']);
    await page.unroute(PLAN_URL, refuse);

    await on(page).planner.do.retry();

    await expect(locators.result.root).toBeVisible();
    await expect(locators.error).toBeHidden();
    await expect(locators.buttons.retry).toBeHidden();
    expect(wishes).toHaveLength(2);
    expect(wishes[1]).toEqual(wishes[0]);
  });
});

staticTest.describe('an answer that is not JSON', () => {
  // The planner logs the parse error it recovers from.
  staticTest.use({ allowedConsoleErrors: { matching: [/SyntaxError/] } });

  staticTest('reads as a network error, which can be retried', async ({ on, page }) => {
    await page.route(PLAN_URL, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '<html>' }),
    );
    const { locators } = on(page).planner;
    await openPlanner(page, on);

    await on(page).planner.do.tapMap(START);
    await on(page).planner.do.tapMap(DESTINATION);

    await expect(locators.error).toHaveText(english['errors.network']);
    await expect(locators.busy).toBeHidden();
    await expect(locators.buttons.retry).toBeVisible();
  });
});

staticTest.describe('leaving the planner', () => {
  const waysOut: { way: string; leave: (page: Page, on: On) => Promise<unknown> }[] = [
    { way: 'its button', leave: (page, on) => on(page).planner.do.close() },
    { way: 'Escape', leave: (page) => page.keyboard.press('Escape') },
    { way: 'Back', leave: (page) => page.goBack() },
  ];

  for (const { way, leave } of waysOut) {
    staticTest(`by ${way} brings the tour list back and keeps the stops`, async ({ on, page }) => {
      const { locators } = on(page).planner;
      await planRoute(page, on);
      await expect(on(page).list()).toBeHidden();

      await leave(page, on);

      await expect(on(page).planner()).toBeHidden();
      await expect(on(page).list()).toBeVisible();
      await expect(locators.pins).toHaveCount(0);
      await expect(on(page).map()).not.toHaveAttribute('data-planned-points');
      await expect(locators.buttons.open).toBeFocused();

      await on(page).planner.do.open();
      await expect(locators.stops).toHaveCount(2);
      await expect(locators.result.root).toBeVisible();
    });
  }

  staticTest('takes its Back step with it when closed by button', async ({ on, page }) => {
    await openPlanner(page, on);

    await on(page).planner.do.close();

    await expect(on(page).planner()).toBeHidden();
    await page.goBack();
    await expect(page).toHaveURL('about:blank');
  });

  staticTest('Escape closes a dialog over the planner, not the planner', async ({ on, page }) => {
    await planRoute(page, on);
    await on(page).main.do.openHelp();
    await expect(on(page).modal.help()).toBeVisible();

    await page.keyboard.press('Escape');

    await expect(on(page).modal.help()).toBeHidden();
    await expect(on(page).planner()).toBeVisible();
  });

  staticTest('by signing out discards the stops and the wishes', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await planRoute(page, on);
    await on(page).planner.do.makeRoundTrip();
    await on(page).planner.do.limitMotorway(5);

    await on(page).main.do.logout();

    await expect(on(page).planner()).toBeHidden();
    await expect(locators.buttons.open).toBeHidden();
    await expect(locators.pins).toHaveCount(0);

    await on(page).main.locators.buttons.login.click();
    await on(page).planner.do.open();
    await expect(locators.stops).toHaveCount(0);
    await expect(locators.roundTrip).not.toBeChecked();
    await expect(locators.motorwayLimit).toHaveValue('20');
  });
});

staticTest.describe('with recorded tours', () => {
  staticTest.use({
    mockAccount: {
      tours: [
        mockTour({
          id: TOUR_ID,
          name: 'Alpine Loop',
          heatmapData: [
            [48.45, 10.45],
            [48.55, 10.55],
          ],
          images: [mockPhoto({ id: 'pinned', lat: 48.5, lon: 10.5 })],
        }),
      ],
    },
  });

  staticTest(
    'an open tour makes way for the planner and is back after it',
    async ({ on, page }) => {
      const map = on(page).map();
      const { markers } = on(page).map.locators.pins;
      await page.goto('/');
      await on(page).list.row('Alpine Loop').do.click();
      await expect(map).toHaveAttribute('data-route-lines', '1');
      await on(page).map.do.showPins();
      await expect(markers).toHaveCount(1);

      await on(page).planner.do.open();
      await expect(on(page).detail()).toBeHidden();
      await expect(map).toHaveAttribute('data-route-lines', '0');
      await expect(markers).toHaveCount(0);

      await page.goBack();
      await expect(on(page).planner()).toBeHidden();
      await expect(on(page).detail()).toBeVisible();
      await expect(on(page).detail.locators.name).toHaveText('Alpine Loop');
      await expect(map).toHaveAttribute('data-route-lines', '1');
      await expect(markers).toHaveCount(1);

      await page.goBack();
      await expect(on(page).detail()).toBeHidden();
    },
  );

  staticTest('tours that load while planning are drawn only after it', async ({ on, page }) => {
    const mapData = gate();
    await page.route('**/api/v1/map', async (route) => {
      await mapData.opened;
      await route.fallback();
    });
    await openPlanner(page, on);
    await on(page).planner.do.tapMap(START);

    const mapResponse = page.waitForResponse('**/api/v1/map');
    mapData.open();
    await (await mapResponse).finished();
    // Planning a route takes longer than drawing tours whose data is here.
    await on(page).planner.do.tapMap(DESTINATION);
    await expect(on(page).planner.locators.result.root).toBeVisible();
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '0');

    await on(page).planner.do.close();
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
  });

  // Opened behind the planner, the tour would take the phone's one map into its hidden panel.
  staticTest.describe('on a phone', () => {
    staticTest.use({ viewport: { width: 390, height: 844 } });

    staticTest('a linked tour that loads while planning stays closed', async ({ on, page }) => {
      const tours = gate();
      await page.route('**/api/v1/tours', async (route) => {
        await tours.opened;
        await route.fallback();
      });
      await page.goto(`/#/tour/${TOUR_ID}`);
      await on(page).planner.do.open();
      await on(page).planner.do.tapMap(START);
      const listed = page.waitForResponse('**/api/v1/tours');
      tours.open();
      await (await listed).finished();

      await on(page).planner.do.tapMap(DESTINATION);
      await expect(on(page).planner.locators.result.root).toBeVisible();
      await expect(on(page).map()).toBeInViewport({ ratio: 1 });

      await page.goBack();
      await expect(on(page).planner()).toBeHidden();
      await expect(on(page).detail()).toBeHidden();
      await expect(on(page).list.row('Alpine Loop')()).toBeVisible();
    });
  });
});

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  staticTest('shows the map and the stops together', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await planRoute(page, on);
    await on(page).a11y.check('route planner on a phone');

    await expect(on(page).map()).toBeInViewport({ ratio: 1 });
    await expect(locators.stops.last()).toBeInViewport({ ratio: 1 });
    const map = await boxOf(on(page).map());
    const firstStop = await boxOf(locators.stops.first());
    expect(firstStop.y).toBeGreaterThanOrEqual(map.y + map.height);
    for (const button of await locators.stopButtons.all()) {
      const { width, height } = await boxOf(button);
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
    }

    // The map stays while the stops scroll beneath it.
    await locators.buttons.downloadGpx.scrollIntoViewIfNeeded();
    await expect(locators.buttons.downloadGpx).toBeInViewport({ ratio: 1 });
    await expect(on(page).map()).toBeInViewport({ ratio: 1 });

    await page.goBack();
    await expect(on(page).list()).toBeVisible();
    await expect(on(page).map()).toBeHidden();
  });

  staticTest('a tap on the map never hits the close button beneath it', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await planRoute(page, on);
    const map = await boxOf(on(page).map());
    const closeTop = async () => (await boxOf(locators.buttons.close)).y;
    const intoTheMap = (await closeTop()) - map.y - map.height / 2;

    await on(page).planner.do.scrollWithWheel(intoTheMap);
    await expect.poll(closeTop).toBeLessThan(map.y + map.height * 0.75);

    // The raw mouse: locator.click() would scroll the page until nothing covers the map.
    const close = await boxOf(locators.buttons.close);
    await page.mouse.click(close.x + close.width / 2, close.y + close.height / 2);
    await expect(locators.stops).toHaveCount(3);
    await expect(on(page).planner()).toBeVisible();
  });

  staticTest('a ride uploaded while planning waits in the list', async ({ on, page }) => {
    const uploaded = mockTour({ id: TOUR_ID, name: 'Evening Ride' });
    await page.route('**/api/v1/tours', (route) =>
      route.request().method() === 'POST'
        ? answer(route, { status: 201, body: listItem(uploaded) })
        : answer(route, { body: [listItem(uploaded)] }),
    );
    await planRoute(page, on);

    await on(page).main.do.openUpload();
    await on(page).modal.upload.do.pickFile({
      name: 'ride.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from('<?xml version="1.0"?><gpx></gpx>'),
    });
    const listed = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/tours') && response.request().method() === 'GET',
    );
    await on(page).modal.upload.do.submit();
    await expect(on(page).main.locators.toasts).toHaveCount(1);
    await (await listed).finished();

    // Planning another stop takes longer than opening a tour whose list entry is here.
    await on(page).planner.do.tapMap(VIA);
    await expect(on(page).planner.locators.result.root).toBeVisible();
    await expect(on(page).planner.locators.stops).toHaveCount(3);
    await expect(on(page).map()).toBeInViewport({ ratio: 1 });

    await on(page).planner.do.close();
    await expect(on(page).detail()).toBeHidden();
    await expect(on(page).list.row('Evening Ride')()).toBeVisible();
  });
});
