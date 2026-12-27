import type { Locator } from '@playwright/test';
import {
  expect,
  json,
  mockPlan,
  mockTour,
  PLANNED_ROUTE,
  ROUTE_NOT_FOUND,
  staticTest,
} from '../fixtures/api-mocks';
import { mapEntry, placesAnswer } from '../fixtures/api-responses';
import {
  DESTINATION,
  PLACES_URL,
  PLAN_URL,
  START,
  VIA,
  gate,
  messagesIn,
  openPlanner,
  planRoute,
  sentLookups,
  sentWishes,
} from '../fixtures/planner-journeys';
import { boxOf, takesEveryTap } from '../geometry';

// The map as a rider knows it from every other app: a double tap zooms, it opens where they ride,
// and its buttons speak their language.

const german = messagesIn('de');

// In the Taunus, far from where the map starts out.
const TAUNUS = mockTour({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Feldberg',
  heatmapData: [
    [50.2, 8.4],
    [50.3, 8.6],
  ],
});

const PLAN = mockPlan({ id: '33333333-3333-4333-8333-333333333333', name: 'Swabian Alb' });

staticTest.describe('two quick taps', () => {
  staticTest('on one spot zoom in and add no stop', async ({ on, page }) => {
    const wishes = sentWishes(page);
    const { locators } = on(page).planner;
    await planRoute(page, on);
    const zoom = Number(await on(page).map.do.settle());

    await on(page).planner.do.doubleTapMap(VIA);

    await expect(on(page).map()).toHaveAttribute('data-zoom', String(zoom + 1));
    await expect(locators.stops).toHaveCount(2);
    await expect(locators.pins).toHaveCount(2);
    await expect(locators.stopStatus).toBeEmpty();
    // The route is as it was, without asking for it again.
    await expect(locators.result.root).toBeVisible();
    await expect(locators.offered.downloadGpx).toBeAttached();
    expect(wishes).toHaveLength(1);

    // The next tap is a stop again.
    await on(page).planner.do.tapMap({ x: 0.2, y: 0.8 });
    await expect(locators.stops).toHaveCount(3);
  });

  staticTest('on one spot leave a search for a route running', async ({ on, page }) => {
    const wishes = sentWishes(page);
    const answer = gate();
    const { locators } = on(page).planner;
    await page.route(PLAN_URL, async (route) => {
      await answer.opened;
      return json(route, { body: PLANNED_ROUTE });
    });
    await openPlanner(page, on);
    await on(page).planner.do.tapMap(START);
    await on(page).planner.do.tapMap(DESTINATION);
    await expect.poll(() => wishes).toHaveLength(1);

    await on(page).planner.do.doubleTapMap(VIA);
    await expect(locators.stops).toHaveCount(2);
    await expect(locators.busy).toBeVisible();
    answer.open();

    await expect(locators.offered.downloadGpx).toBeAttached();
    expect(wishes).toHaveLength(1);
  });

  staticTest.describe('after a route was refused', () => {
    staticTest.use({ allowedConsoleErrors: { matching: [/status of 400/] } });

    staticTest('leave the reason on screen', async ({ on, page }) => {
      const wishes = sentWishes(page);
      const { locators } = on(page).planner;
      await page.route(PLAN_URL, (route) => json(route, { status: 400, body: ROUTE_NOT_FOUND }));
      await openPlanner(page, on);
      await on(page).planner.do.tapMap(START);
      await on(page).planner.do.tapMap(DESTINATION);
      await expect(locators.error).toBeVisible();

      await on(page).planner.do.doubleTapMap(VIA);

      await expect(locators.stops).toHaveCount(2);
      await expect(locators.error).toBeVisible();
      await expect(locators.buttons.retry).toBeVisible();
      expect(wishes).toHaveLength(1);
    });
  });

  staticTest('on two spots are two stops', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openPlanner(page, on);
    const zoom = await on(page).map.do.settle();

    await Promise.all([on(page).planner.do.tapMap(START), on(page).planner.do.tapMap(DESTINATION)]);

    await expect(locators.stops).toHaveCount(2);
    await expect(on(page).map()).toHaveAttribute('data-zoom', zoom);
  });

  staticTest.describe('with a stop selected', () => {
    staticTest.use({ mockAccount: { tours: [], plans: [PLAN] } });

    staticTest('leave it selected, to be replaced after the zoom', async ({ on, page }) => {
      const { locators } = on(page).planner;
      await page.goto('/');
      await on(page).plans.do.open(PLAN.name);
      await on(page).map.do.settle();
      const places = await locators.stopPlaces.allTextContents();
      await on(page).planner.do.selectStop(1);

      await on(page).planner.do.doubleTapMap(VIA);

      await expect(locators.stopPlaces).toHaveText(places);
      await expect(locators.selection.root).toBeVisible();
      await expect(locators.stopMains.nth(1)).toHaveAttribute('aria-pressed', 'true');
      await expect(locators.stopMains.nth(1)).toBeFocused();
      // Nothing was changed that could be undone.
      await expect(on(page).main.locators.toasts).toHaveCount(0);
      await on(page).map.do.settle();

      await on(page).planner.do.tapMap(VIA);
      await expect(locators.stopPlaces.first()).toHaveText(places[0]);
      await expect(locators.stopPlaces.last()).not.toHaveText(places[1]);
      await expect(locators.selection.root).toBeHidden();
    });
  });
});

staticTest.describe('on a phone', () => {
  staticTest.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    mockAccount: { tours: [TAUNUS] },
  });

  staticTest('opens where the tours are, and searches there', async ({ on, page }) => {
    const lookups = sentLookups(page);
    await openPlanner(page, on);
    await expect(on(page).map()).not.toHaveAttribute('data-zoom', '6');
    await on(page).map.do.settle();

    await on(page).planner.do.searchPlace('Neustadt');

    await expect.poll(() => lookups).toHaveLength(1);
    expect(lookups[0].near?.lat).toBeCloseTo(50.25, 1);
    expect(lookups[0].near?.lon).toBeCloseTo(8.5, 1);
  });

  staticTest('goes there too when the tours arrive later', async ({ on, page }) => {
    const answer = gate();
    await page.route('**/api/v1/tours', async (route) => {
      await answer.opened;
      return route.fallback();
    });
    await openPlanner(page, on);
    expect(await on(page).map.do.settle()).toBe('6');

    answer.open();

    await expect(on(page).map()).not.toHaveAttribute('data-zoom', '6');
  });

  staticTest('leaves the map alone once a stop is set', async ({ on, page }) => {
    const answer = gate();
    await page.route('**/api/v1/map', async (route) => {
      await answer.opened;
      return json(route, { body: [mapEntry(TAUNUS)] });
    });
    const asked = page.waitForRequest('**/api/v1/map');
    const { locators } = on(page).planner;
    await openPlanner(page, on);
    await asked;
    await on(page).planner.do.tapMap(START);
    await expect(locators.stops).toHaveCount(1);
    const loaded = page.waitForResponse('**/api/v1/map');

    answer.open();

    await (await loaded).finished();
    expect(await on(page).map.do.settle()).toBe('6');
  });

  staticTest('a late search answer leaves the rider at the stops', async ({ on, page }) => {
    const answer = gate();
    const { locators } = on(page).planner;
    await openPlanner(page, on);
    for (const spot of [START, VIA, DESTINATION, { x: 0.8, y: 0.8 }]) {
      await on(page).planner.do.tapMap(spot);
    }
    await expect(locators.result.root).toBeVisible();
    await page.route(PLACES_URL, async (route) => {
      await answer.opened;
      return json(route, {
        body: placesAnswer([{ name: 'Rüdesheim', detail: 'Hessen', lat: 49.98, lon: 7.92 }]),
      });
    });
    await on(page).planner.do.searchPlace('Rüdesheim');
    await locators.reportMapError.scrollIntoViewIfNeeded();
    expect(await takesEveryTap(locators.search.input)).toBe(false);
    const { y } = await boxOf(locators.reportMapError);

    answer.open();

    await expect(locators.search.places).toHaveCount(1);
    await expect(locators.reportMapError).toBeInViewport({ ratio: 1 });
    expect(Math.abs((await boxOf(locators.reportMapError)).y - y)).toBeLessThan(80);
    await expect(locators.search.submit).toBeFocused();
  });

  staticTest('has zoom buttons large enough for a thumb', async ({ on, page }) => {
    await openPlanner(page, on);

    for (const button of [on(page).map.locators.zoomIn, on(page).map.locators.zoomOut]) {
      const { width, height } = await boxOf(button);
      expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
      await expect(button).toHaveCSS('border-radius', '0px');
    }
    // As wide as the other buttons of the map.
    expect((await boxOf(on(page).map.locators.zoomControl)).width).toBe(44);
  });
});

staticTest.describe('in German', () => {
  staticTest.use({ locale: 'de-DE' });

  staticTest('the zoom buttons are named in German', async ({ on, page }) => {
    const { zoomIn, zoomOut } = on(page).map.locators;
    await page.goto('/');

    for (const { button, name } of [
      { button: zoomIn, name: german['map.zoomIn'] },
      { button: zoomOut, name: german['map.zoomOut'] },
    ]) {
      await expect(button).toHaveAccessibleName(name);
      await expect(button).toHaveAttribute('title', name);
    }
  });
});

/** The colours a slider shows, as `r,g,b`: at its start, where its value is, and at its end. */
async function coloursAlong(slider: Locator) {
  const picture = (await slider.screenshot({ animations: 'disabled' })).toString('base64');
  return slider.evaluate(async (element: HTMLInputElement, encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (letter) => letter.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const drawn = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    drawn.drawImage(image, 0, 0);
    const share = (element.valueAsNumber - +element.min) / (+element.max - +element.min);
    return [0.02, share, 0.98].map((along) => {
      const x = Math.floor(image.width * along);
      const [red, green, blue] = drawn.getImageData(x, image.height / 2, 1, 1).data;
      return `${red},${green},${blue}`;
    });
  }, picture);
}

for (const colorScheme of ['light', 'dark'] as const) {
  staticTest(`the motorway slider keeps a quiet track in ${colorScheme}`, async ({ on, page }) => {
    await page.emulateMedia({ colorScheme });
    await openPlanner(page, on);
    const { motorwayLimit } = on(page).planner.locators;
    await on(page).planner.do.limitMotorway(50);
    await motorwayLimit.scrollIntoViewIfNeeded();

    const [before, thumb, after] = await coloursAlong(motorwayLimit);

    expect(before).toBe(after);
    expect(thumb).not.toBe(before);
    const [red, , blue] = thumb.split(',').map(Number);
    expect(red, 'the thumb is orange').toBeGreaterThan(blue + 100);
  });
}
