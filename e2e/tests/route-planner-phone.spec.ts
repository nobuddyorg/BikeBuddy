import type { Locator } from '@playwright/test';
import {
  expect,
  json,
  mockPlan,
  mockTour,
  ROUTE_NOT_FOUND,
  staticTest,
} from '../fixtures/api-mocks';
import { FOUND_CASTLE, FOUND_STREET, listItem, placesAnswer } from '../fixtures/api-responses';
import {
  DESTINATION,
  PLACES_URL,
  PLAN_URL,
  START,
  VIA,
  gate,
  openPlanner,
  planRoute,
  sentWishes,
} from '../fixtures/planner-journeys';
import { boxOf } from '../geometry';

// The phone shows map and stops together: the map stays put while the panel scrolls below it.

const TOUR_ID = '11111111-1111-4111-8111-111111111111';

staticTest.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

/** Whether the element itself is what shows at its corners and its middle. */
const isUncovered = (locator: Locator) =>
  locator.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const [middle, centre] = [(left + right) / 2, (top + bottom) / 2];
    // At each edge, not in the corners, which a round field does not fill.
    const spots = [
      [middle, centre],
      ...[left + 4, right - 4].map((x) => [x, centre]),
      ...[top + 4, bottom - 4].map((y) => [middle, y]),
    ];
    return spots.every(([x, y]) => element.contains(document.elementFromPoint(x, y)));
  });

/** Presses Tab until the control has the focus. */
async function focusByTab(control: Locator) {
  await expect(async () => {
    await control.page().keyboard.press('Tab');
    await expect(control).toBeFocused({ timeout: 100 });
  }).toPass({ intervals: [0] });
}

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
  await locators.reportMapError.scrollIntoViewIfNeeded();
  await expect(locators.reportMapError).toBeInViewport({ ratio: 1 });
  await expect(on(page).map()).toBeInViewport({ ratio: 1 });

  await page.goBack();
  await expect(on(page).list()).toBeVisible();
  await expect(on(page).map()).toBeHidden();
});

for (const { screen, viewport } of [
  { screen: 'a phone', viewport: { width: 390, height: 844 } },
  { screen: 'a phone held sideways', viewport: { width: 844, height: 390 } },
  { screen: 'a small phone held sideways', viewport: { width: 740, height: 360 } },
  { screen: 'a phone showing two apps', viewport: { width: 360, height: 402 } },
  { screen: 'a low desktop window', viewport: { width: 1366, height: 650 } },
]) {
  staticTest.describe(`on ${screen}`, () => {
    staticTest.use({ viewport, allowedConsoleErrors: { matching: [/status of 400/] } });

    staticTest('the search for a route and its failure are in view', async ({ on, page }) => {
      const answer = gate();
      await page.route(PLAN_URL, async (route) => {
        await answer.opened;
        return json(route, { status: 400, body: ROUTE_NOT_FOUND });
      });
      const { locators } = on(page).planner;
      await openPlanner(page, on);
      for (const spot of [START, VIA, DESTINATION]) await on(page).planner.do.tapMap(spot);

      await expect(locators.busy).toBeInViewport({ ratio: 1 });
      expect(await isUncovered(locators.busy)).toBe(true);
      answer.open();

      await expect(locators.error).toBeInViewport({ ratio: 1 });
      await expect(locators.buttons.retry).toBeInViewport({ ratio: 1 });
      expect(await isUncovered(locators.error)).toBe(true);
      expect(await isUncovered(locators.buttons.retry)).toBe(true);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      // Down to the very edge: no strip of the settings shows beneath.
      const notice = await boxOf(locators.outcome);
      expect(notice.y + notice.height).toBeCloseTo(viewport.height, 0);

      // Whatever the keyboard reaches stays clear of it.
      await locators.title.focus();
      for (const control of [
        locators.stopButtons.last(),
        locators.buttons.addMapCentre,
        locators.save.name,
        locators.reportMapError,
        locators.buttons.retry,
        locators.buttons.save,
      ]) {
        await focusByTab(control);
        expect(await isUncovered(control), await control.ariaSnapshot()).toBe(true);
      }
    });
  });
}

staticTest('each place found takes two lines, however long its detail', async ({ on, page }) => {
  await page.route(PLACES_URL, (route) =>
    json(route, { body: placesAnswer([FOUND_CASTLE, FOUND_STREET]) }),
  );
  const { places } = on(page).planner.locators.search;
  await openPlanner(page, on);

  await on(page).planner.do.searchPlace('koenigsbourg');

  await expect(places).toHaveCount(2);
  const castle = await boxOf(places.first());
  const street = await boxOf(places.last());
  expect(castle.height).toBe(street.height);
});

staticTest(
  'the way back stays above the map, however far the page has scrolled',
  async ({ on, page }) => {
    const { close } = on(page).planner.locators.buttons;
    await planRoute(page, on);
    const before = await boxOf(close);
    expect(before.y + before.height).toBeLessThanOrEqual((await boxOf(on(page).map())).y);

    await on(page).planner.do.scrollWithWheel(400);

    await expect.poll(() => boxOf(close)).toEqual(before);
    await close.click();
    await expect(on(page).planner()).toBeHidden();
  },
);

staticTest('a ride uploaded while planning waits in the list', async ({ on, page }) => {
  const uploaded = mockTour({ id: TOUR_ID, name: 'Evening Ride' });
  await page.route('**/api/v1/tours', (route) =>
    route.request().method() === 'POST'
      ? json(route, { status: 201, body: listItem(uploaded) })
      : json(route, { body: [listItem(uploaded)] }),
  );
  await planRoute(page, on);

  // Held upright, the planner covers the + of the bar.
  const upright = page.viewportSize()!;
  await page.setViewportSize({ width: upright.height, height: upright.width });
  await on(page).main.do.openUpload();
  await on(page).modal.upload.do.pickFile({
    name: 'ride.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from('<?xml version="1.0"?><gpx></gpx>'),
  });
  const listed = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/tours') && response.request().method() === 'GET',
  );
  await on(page).modal.upload.do.submit();
  await expect(on(page).main.locators.toasts).toHaveCount(1);
  await (await listed).finished();
  await page.setViewportSize(upright);

  // Planning another stop takes longer than opening a tour whose list entry is here.
  await on(page).planner.do.tapMap(VIA);
  await expect(on(page).planner.locators.result.root).toBeVisible();
  await expect(on(page).planner.locators.stops).toHaveCount(3);
  await expect(on(page).map()).toBeInViewport({ ratio: 1 });

  await on(page).planner.do.close();
  await expect(on(page).detail()).toBeHidden();
  await expect(on(page).list.row('Evening Ride')()).toBeVisible();
});

staticTest('a found place is picked with the map in view all along', async ({ on, page }) => {
  const { locators } = on(page).planner;
  await openPlanner(page, on);

  await on(page).planner.do.searchPlace('Rüdesheim');

  await expect(locators.search.places.last()).toBeInViewport({ ratio: 1 });
  // Off the field, which closes the keyboard, and on to what was found.
  await expect(locators.search.places.first()).toBeFocused();
  const map = await boxOf(on(page).map());
  const firstPlace = await boxOf(locators.search.places.first());
  expect(firstPlace.y).toBeGreaterThanOrEqual(map.y + map.height);

  await on(page).planner.do.pickPlace(0);
  await expect(locators.stopPlaces).toHaveText(['Rüdesheim']);
  await expect(on(page).map()).toBeInViewport({ ratio: 1 });
  // In the search field, the focus would bring the keyboard up over the map.
  await expect(locators.title).toBeFocused();
  // Searched with Enter, which counts as a keyboard: still no frame around the heading.
  await expect(locators.title).toHaveCSS('outline-style', 'none');
});

staticTest('a search without a result keeps the focus beside it', async ({ on, page }) => {
  await page.route(PLACES_URL, (route) => json(route, { body: placesAnswer([]) }));
  const { search } = on(page).planner.locators;
  await openPlanner(page, on);

  await on(page).planner.do.searchPlace('Rüdeshiem');

  await expect(search.status).not.toBeEmpty();
  await expect(search.submit).toBeFocused();
});

staticTest.describe('with a saved plan', () => {
  staticTest.use({
    mockAccount: {
      tours: [],
      plans: [mockPlan({ id: '33333333-3333-4333-8333-333333333333', name: 'Swabian Alb' })],
    },
  });

  staticTest('opens it on the map without planning it again', async ({ on, page }) => {
    const wishes = sentWishes(page);
    const { locators } = on(page).planner;
    await page.goto('/');

    await on(page).plans.do.open('Swabian Alb');

    await expect(locators.result.root).toBeVisible();
    await expect(on(page).map()).toBeInViewport({ ratio: 1 });
    await expect(locators.pins).toHaveCount(2);
    for (const pin of await locators.pins.all()) await expect(pin).toBeInViewport({ ratio: 1 });
    await on(page).a11y.check('saved plan on a phone');

    await locators.reportMapError.scrollIntoViewIfNeeded();
    await expect(locators.reportMapError).toBeInViewport({ ratio: 1 });
    await expect(on(page).map()).toBeInViewport({ ratio: 1 });
    expect(wishes).toEqual([]);

    // Nothing covers the next steps once it is saved.
    await on(page).planner.do.setName('Swabian Alb');
    await expect(locators.buttons.save).toBeHidden();
    await on(page).planner.do.setName('Alb');
    await on(page).planner.do.save();
    await expect(locators.save.status).toBeVisible();
    await expect(on(page).main.locators.toasts).toHaveCount(0);

    await page.goBack();
    await expect(on(page).planner()).toBeHidden();
    await expect(on(page).plans.row('Alb')).toBeVisible();
  });

  // 1280 × 1024 at 400 % (WCAG 1.4.10): pinned, the map would leave a third of the window.
  staticTest.describe('at 400 % zoom', () => {
    staticTest.use({ viewport: { width: 320, height: 256 } });

    staticTest('covers no control that has the focus', async ({ on, page }) => {
      const { locators } = on(page).planner;
      await page.goto('/');
      await on(page).plans.do.open('Swabian Alb');
      await expect(locators.title).toBeFocused();
      await on(page).planner.do.openOptions();
      await on(page).planner.do.setName('Alb');
      await locators.title.focus();

      for (const control of [
        locators.search.input,
        locators.stopButtons.last(),
        locators.buttons.addMapCentre,
        locators.save.name,
        locators.roundTrip,
        locators.curvy,
        locators.reportMapError,
        locators.buttons.save,
      ]) {
        await focusByTab(control);
        expect(await isUncovered(control), await control.ariaSnapshot()).toBe(true);
      }
      // The slider brings its value along, whose lower edge lies in the slider's own touch target.
      await locators.motorwayLimit.focus();
      const valueShows = await locators.motorwayLimitLabel.evaluate((value) => {
        const { left, top } = value.getBoundingClientRect();
        return value.contains(document.elementFromPoint(left + 2, top + 2));
      });
      expect(valueShows).toBe(true);
    });
  });
});
