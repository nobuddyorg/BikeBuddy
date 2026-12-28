import type { Route } from '@playwright/test';
import { expect, json, staticTest } from '../fixtures/api-mocks';
import { english, message } from '../fixtures/collection-journeys';
import { gate } from '../fixtures/planner-journeys';
import { accountWith, dayOf, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { FOUR_WEEKS, OVER, OVER_A_LAKE, TWELVE_DAYS, WEEKEND } from '../fixtures/trips';
import { boxOf } from '../geometry';

// An open trip on the map: what a tap or a drag there does, and what is drawn while routes are missing.

const DAY_ROUTES = '**/api/v1/collections/*/routes';
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true };
const CANAL = 'Hotel on the Canal';
const NEW_PLACE = 'Village of the lookup';

const dayIdOf = (route: Route) => (route.request().postDataJSON() as { dayId: string }).dayId;
const problem = (key: string) => ({ error: key });

// Its two days are one road, there and back.
const THERE_AND_BACK = { ...OVER, startDate: '2090-10-03' };

staticTest.use({ mockAccount: accountWith(WEEKEND, TWELVE_DAYS, FOUR_WEEKS, THERE_AND_BACK) });

staticTest.describe('a line', () => {
  staticTest('selects its day with a tap, and has a menu with the next', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { a11y, main, map, trip, tripMap } = on(page);
    const { entries, menu, stops } = tripMap.locators;
    await expect(map()).toHaveAttribute('data-lines', '3');
    await expect(stops).toHaveCount(0);

    await tripMap.do.clickDay(2);
    await expect(trip.dayHead(2)).toHaveAttribute('aria-expanded', 'true');
    await expect(map()).toHaveAttribute('data-selected-line', dayOf(WEEKEND, 2).id);
    await expect(page).toHaveURL(new RegExp(`/day/${dayOf(WEEKEND, 2).id}$`));
    await expect(stops).toHaveCount(2);
    await expect(menu).toBeHidden();

    await tripMap.do.clickDay(2);
    await expect(entries.stop).toBeFocused();
    await expect(entries.otherRoad).toBeVisible();
    // Two stops still lie behind the finger.
    await expect(entries.sleep).toBeHidden();
    await main.do.scrollToTop();
    await a11y.check('the menu of a line');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trip.dayHead(2)).toBeFocused();
    await expect(trip.dayHead(2)).toHaveAttribute('aria-expanded', 'true');
  });

  staticTest('is lifted by the list too, and all are shown again', async ({ on, page }) => {
    await openTrip(page, { on, trip: FOUR_WEEKS });
    const { map, trip } = on(page);
    const wholeTrip = await map.do.settle();

    await trip.dayHead(3).click();
    await expect(map()).toHaveAttribute('data-selected-line', dayOf(FOUR_WEEKS, 3).id);
    expect(Number(await map.do.settle())).toBeGreaterThan(Number(wholeTrip));

    await trip.dayHead(3).click();
    await expect(map()).toHaveAttribute('data-selected-line', '');
    expect(await map.do.settle()).toBe(wholeTrip);
  });

  staticTest('is shown by the mouse on its day, and the day by its line', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { map, trip, tripMap } = on(page);
    const { discMarkers } = map.locators;
    await trip.dayHead(3).hover();
    await expect(discMarkers.nth(2)).toContainClass('pointed');
    await expect(map()).toHaveAttribute('data-selected-line', '');
    await tripMap.number(2).hover();
    await expect(trip.day(2)).toContainClass('pointed');
    await expect(discMarkers.nth(2)).not.toContainClass('pointed');

    // Nothing else is shown while a menu is about one of them.
    await on(page).tripDay(1).do.openMenu();
    await trip.dayHead(3).hover();
    await expect(discMarkers.nth(2)).not.toContainClass('pointed');
  });

  staticTest('lets go with Escape, and all are shown again', async ({ on, page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openTrip(page, { on, trip: FOUR_WEEKS });
    const { map, trip } = on(page);
    const wholeTrip = await map.do.settle();
    await trip.dayHead(3).click();
    expect(Number(await map.do.settle())).toBeGreaterThan(Number(wholeTrip));

    await page.keyboard.press('Escape');
    await expect(trip.dayHead(3)).toHaveAttribute('aria-expanded', 'false');
    expect(await map.do.settle()).toBe(wholeTrip);
  });

  staticTest('takes a stop where it is tapped', async ({ collectionApi, on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { trip, tripMap } = on(page);
    await trip.dayHead(2).click();
    await tripMap.do.clickDay(2);
    await tripMap.locators.entries.stop.click();

    await expect(tripMap.locators.stops).toHaveCount(3);
    await expect(trip.locators.status).toHaveText(english['trip.did.stopAdded']);
    // The rider chose it by its name.
    await expect(on(page).main.locators.toasts).toHaveCount(0);
    await expect.poll(() => dayOf(storedTrip(collectionApi, WEEKEND), 2).stops.length).toBe(3);
    await trip.locators.buttons.undo.click();
    await expect(tripMap.locators.stops).toHaveCount(2);
  });

  staticTest('is split where it is tapped', async ({ collectionApi, on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { trip, tripMap } = on(page);
    await trip.dayHead(3).click();
    await tripMap.do.clickDay(3);
    await tripMap.locators.entries.split.click();

    await expect(trip.locators.days).toHaveCount(4);
    await expect(tripMap.locators.hotels).toHaveCount(3);
    await expect.poll(() => storedTrip(collectionApi, WEEKEND).days.length).toBe(4);
  });

  staticTest('ends a day where it is tapped', async ({ collectionApi, on, page }) => {
    const nightOf = () => storedTrip(collectionApi, THERE_AND_BACK).stays[0];
    const [before] = THERE_AND_BACK.stays;
    await openTrip(page, { on, trip: THERE_AND_BACK });
    const { trip, tripMap } = on(page);
    await trip.dayHead(1).click();
    await tripMap.do.clickDay(1);
    await tripMap.locators.entries.sleep.click();

    // Nearer to the start, which is in the east.
    await expect.poll(() => nightOf().lon).toBeGreaterThan(before.lon + 0.2);
    await trip.locators.buttons.undo.click();
    await expect.poll(() => nightOf().lon).toBe(before.lon);
  });

  staticTest('leads around a closed road', async ({ collectionApi, on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { trip, tripMap } = on(page);
    await trip.dayHead(2).click();
    await tripMap.do.clickDay(2);
    await tripMap.locators.entries.closed.click();

    await expect(tripMap.locators.closures).toHaveCount(1);
    await expect.poll(() => dayOf(storedTrip(collectionApi, WEEKEND), 2).avoid?.length).toBe(1);
  });
});

staticTest.describe('another road', () => {
  staticTest('is chosen from those on the map', async ({ collectionApi, on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { a11y, main, map, trip, tripMap } = on(page);
    const { entries, roads, throughs } = tripMap.locators;
    await trip.dayHead(2).click();
    await tripMap.do.clickDay(2);
    await entries.otherRoad.click();
    await expect(roads.choices).toHaveCount(2);
    await expect(roads.choices.first()).toContainText(/^A.*−\d+ km · −\d+ mins/);
    // As high as its two lines, clear of the buttons above it.
    expect((await boxOf(roads.chooser)).y).toBeGreaterThan((await boxOf(map())).y + 200);
    await main.do.scrollToTop();
    await a11y.check('the choice between roads');

    await page.keyboard.press('Escape');
    await expect(roads.chooser).toBeHidden();
    await expect(trip.dayHead(2)).toHaveAttribute('aria-expanded', 'true');

    await tripMap.do.clickDay(2);
    await entries.otherRoad.click();
    await roads.choices.nth(1).click();
    await expect(roads.chooser).toBeHidden();
    await expect(throughs).toHaveCount(1);
    await expect
      .poll(() => dayOf(storedTrip(collectionApi, WEEKEND), 2).stops.filter((stop) => stop.through))
      .toHaveLength(1);
  });

  staticTest('may not be there', async ({ on, page }) => {
    await page.route('**/api/v1/routes/alternatives', (route) =>
      json(route, { body: { alternatives: [] } }),
    );
    await openTrip(page, { on, trip: WEEKEND });
    const { trip, tripMap } = on(page);
    const { entries, roads } = tripMap.locators;
    await trip.dayHead(2).click();
    await tripMap.do.clickDay(2);
    await entries.otherRoad.click();

    await expect(roads.status).toHaveText(english['trip.noOtherRoad']);
    await roads.close.click();
    await expect(roads.chooser).toBeHidden();
  });
});

staticTest.describe('on a phone', () => {
  staticTest.use(PHONE);

  staticTest('two lines under one finger ask which day', async ({ on, page }) => {
    await openTrip(page, { on, trip: THERE_AND_BACK });
    const { a11y, lineChooser, map, trip, tripMap } = on(page);
    const { ends, hotels } = tripMap.locators;
    // The road there and the one back cross here.
    await tripMap.do.touchBetween({ from: ends.first(), to: hotels.first(), share: 0.6 });

    await expect(lineChooser.locators.lines).toHaveCount(2);
    await expect(lineChooser.line('3 Oct')).toHaveCount(1);
    await a11y.check('two days under one finger');
    await lineChooser.line('4 Oct').tap();
    await expect(trip.dayHead(2)).toHaveAttribute('aria-expanded', 'true');
    await expect(map()).toHaveAttribute('data-selected-line', dayOf(THERE_AND_BACK, 2).id);
  });

  for (const width of [390, 320]) {
    staticTest(`the menu and the roads fit into ${width} pixels`, async ({ on, page }) => {
      await page.setViewportSize({ width, height: 700 });
      await openTrip(page, { on, trip: WEEKEND });
      const { trip, tripMap } = on(page);
      const { entries, menu, roads } = tripMap.locators;
      await trip.dayHead(2).tap();
      await tripMap.do.touchDay(2);
      await expect(menu).toBeInViewport({ ratio: 1 });
      await entries.otherRoad.tap();
      await expect(roads.choices).toHaveCount(2);
      await expect(roads.chooser).toBeInViewport({ ratio: 1 });
      await expect(roads.close).toBeInViewport({ ratio: 1 });
    });
  }
});

staticTest.describe('beside all lines', () => {
  staticTest('a tap adds a stop to the open day only', async ({ collectionApi, on, page }) => {
    await page.route('**/api/v1/places/lookup', (route) =>
      json(route, { body: { places: [{ name: NEW_PLACE, lat: 48, lon: 7 }] } }),
    );
    await openTrip(page, { on, trip: WEEKEND });
    const { map, trip, tripMap } = on(page);
    const beside = { right: 90 };
    const { days } = trip.locators;
    const { menu, stops } = tripMap.locators;
    await tripMap.do.clickDay(2, beside);
    await expect(map()).toHaveAttribute('data-selected-line', '');
    await expect(days).toHaveCount(3);

    await trip.dayHead(2).click();
    await tripMap.do.clickDay(2);
    await expect(menu).toBeVisible();
    // This one only closes the menu.
    await tripMap.do.clickDay(2, beside);
    await expect(menu).toBeHidden();

    await tripMap.do.clickDay(2, beside);
    await expect(stops).toHaveCount(3);
    await expect(tripMap.pinNamed(NEW_PLACE)).toHaveCount(1);
    await expect
      .poll(() => dayOf(storedTrip(collectionApi, WEEKEND), 2).stops.map(({ name }) => name))
      .toContain(NEW_PLACE);
    await expect(on(page).main.locators.toasts).toHaveText([
      new RegExp(english['trip.did.stopAdded']),
    ]);
    await on(page).main.do.undo();
    await expect(stops).toHaveCount(2);
  });
});

staticTest.describe('a marker', () => {
  staticTest('of a hotel says how many nights, and selects it', async ({ on, page }) => {
    await openTrip(page, { on, trip: TWELVE_DAYS });
    const { trip, tripMap, tripNight } = on(page);
    const { ideas, nights } = tripMap.locators;
    await expect(ideas).toHaveCount(1);
    await trip.dayHead(4).click();
    await expect(nights).toHaveText(['3']);
    const hotel = tripMap.pinNamed(`${CANAL}, 3 nights`);
    await expect(hotel).toHaveCount(1);

    await hotel.click();
    await expect(tripNight(2).locators.hotel).toHaveAttribute('aria-expanded', 'true');
    await expect(hotel).toContainText(CANAL);
    await hotel.click();
    await expect(tripMap.locators.stay).toContainText(CANAL);
  });

  staticTest('of a hotel can be dragged elsewhere', async ({ collectionApi, on, page }) => {
    const canal = () => storedTrip(collectionApi, WEEKEND).stays.find(({ name }) => name === CANAL);
    await openTrip(page, { on, trip: WEEKEND });
    const { trip, tripMap } = on(page);
    await trip.dayHead(2).click();
    await tripMap.do.drag(tripMap.locators.hotels.nth(1), { right: 80, below: -60 });

    await expect(trip.locators.buttons.undo).toBeEnabled();
    await expect.poll(canal).toBeUndefined();
  });

  staticTest('of a stop can be dragged elsewhere', async ({ collectionApi, on, page }) => {
    const [before] = dayOf(WEEKEND, 2).stops;
    const stop = () => dayOf(storedTrip(collectionApi, WEEKEND), 2).stops[0];
    await openTrip(page, { on, trip: WEEKEND });
    const { trip, tripMap } = on(page);
    await trip.dayHead(2).click();
    await tripMap.do.drag(tripMap.locators.stops.first(), { right: 60 });

    await expect.poll(() => stop().lon).toBeGreaterThan(before.lon);
    expect(stop().lat).toBeCloseTo(before.lat, 1);
    await trip.locators.buttons.undo.click();
    await expect.poll(() => stop().lon).toBe(before.lon);
  });

  staticTest('of an idea puts it into a day', async ({ on, page }) => {
    await openTrip(page, { on, trip: TWELVE_DAYS });
    const { trip, tripMap } = on(page);
    await trip.dayHead(6).click();
    await tripMap.locators.ideas.click();
    await tripMap.do.chooseDay('Day 6');

    await expect(tripMap.locators.ideas).toHaveCount(0);
    await expect(tripMap.pinNamed('Lac de Joux')).toHaveCount(1);
    await expect(trip.dayHead(6)).toHaveAttribute('aria-expanded', 'true');
  });
});

staticTest.describe('without its route', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of (400|429|503)/] } });

  staticTest('a day is a dotted line, then a road', async ({ collectionApi, on, page }) => {
    collectionApi.forgetRoutes();
    const { open, opened } = gate();
    await page.route(DAY_ROUTES, async (route) => {
      await opened;
      return route.fallback();
    });
    await openTrip(page, { on, trip: WEEKEND });
    const { map, trip } = on(page);
    await expect(map()).toHaveAttribute('data-drafts', 'straight straight straight');
    await trip.dayHead(3).click();
    await expect(map()).toHaveAttribute('data-selected-line', dayOf(WEEKEND, 3).id);
    open();
    await expect(map()).toHaveAttribute('data-drafts', '');
  });

  staticTest('a changed day keeps its old line meanwhile', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { map, trip, tripMap } = on(page);
    const { open, opened } = gate();
    await trip.dayHead(2).click();
    await page.route(DAY_ROUTES, async (route) => {
      await opened;
      return route.fallback();
    });
    await tripMap.do.clickDay(2);
    await tripMap.locators.entries.stop.click();
    await expect(map()).toHaveAttribute('data-drafts', 'old');
    open();
    await expect(map()).toHaveAttribute('data-drafts', '');
  });

  staticTest('the others are calculated all the same', async ({ collectionApi, on, page }) => {
    collectionApi.forgetRoutes();
    await page.route(DAY_ROUTES, (route) =>
      dayIdOf(route) === dayOf(WEEKEND, 1).id
        ? json(route, { status: 400, body: problem('errors.routeNotFound') })
        : route.fallback(),
    );
    await openTrip(page, { on, trip: WEEKEND });
    const { map, tripMap } = on(page);
    await expect(map()).toHaveAttribute('data-drafts', 'straight');
    await expect(tripMap.locators.routeStatus).toBeEmpty();
  });

  staticTest('too many requests wait, and say so', async ({ collectionApi, on, page }) => {
    collectionApi.forgetRoutes();
    let isLimited = true;
    await page.route(DAY_ROUTES, (route) =>
      isLimited
        ? json(route, { status: 429, body: problem('errors.routeRateLimited') })
        : route.fallback(),
    );
    await page.clock.install();
    await openTrip(page, { on, trip: WEEKEND });
    const { map, tripMap } = on(page);
    const { routeStatus } = tripMap.locators;
    await expect(routeStatus).toHaveText(message('trip.waitSeconds.other', { count: 5 }));
    await page.clock.fastForward(6000);
    await expect(routeStatus).toHaveText(message('trip.waitSeconds.other', { count: 30 }));
    isLimited = false;
    await page.clock.fastForward(31_000);
    await expect(map()).toHaveAttribute('data-drafts', '');
    await expect(routeStatus).toBeEmpty();
  });

  staticTest('a server that is down is left alone', async ({ collectionApi, on, page }) => {
    collectionApi.forgetRoutes();
    const asked: string[] = [];
    await page.route(DAY_ROUTES, (route) => {
      asked.push(dayIdOf(route));
      return json(route, { status: 503, body: problem('errors.routingUnavailable') });
    });
    await page.clock.install();
    await openTrip(page, { on, trip: FOUR_WEEKS });
    const { tripMap } = on(page);
    for (const tries of [1, 2]) {
      await expect.poll(() => asked.length).toBe(tries);
      await page.clock.fastForward(5000);
    }
    await expect(tripMap.locators.routeStatus).toHaveText(english['trip.routesDown']);
    expect(asked).toEqual(Array(3).fill(dayOf(FOUR_WEEKS, 1).id));
  });
});

staticTest.describe('a trip over a lake', () => {
  staticTest.use({ mockAccount: accountWith(OVER_A_LAKE) });

  staticTest('shows where its way is a ferry, faint beside another day', async ({ on, page }) => {
    await openTrip(page, { on, trip: OVER_A_LAKE });
    const { map, trip, tripMap } = on(page);
    const { ferries, tolls } = tripMap.locators;

    await expect(ferries).toBeVisible();
    await expect(ferries).not.toContainClass('dimmed');
    await expect(tolls).toHaveCount(0);
    await expect(map()).toHaveAttribute('data-road-bands', 'ferry');

    await tripMap.do.clickDay(2);

    await expect(ferries).toContainClass('dimmed');
    await trip.do.close();
    await expect(ferries).toHaveCount(0);
    await expect(map()).not.toHaveAttribute('data-road-bands');
  });
});

staticTest('the keyboard alone reaches the menu of a line', async ({ on, page }) => {
  await openTrip(page, { on, trip: THERE_AND_BACK });
  const { lineChooser, map, trip, tripMap } = on(page);
  const { entries, menu, stops } = tripMap.locators;
  // So far out that the road there and the one back both are at the centre.
  await map().focus();
  for (let step = 0; step < 3; step += 1) {
    await page.keyboard.press('-');
    await map.do.settle();
  }
  const chooseSecondDay = async () => {
    await lineChooser.locators.openAtCentre.focus();
    await page.keyboard.press('Enter');
    await expect(lineChooser.locators.lines.first()).toBeFocused();
    // Which of the two is nearer to the centre depends on the size of the map.
    await lineChooser.line('4 Oct').press('Enter');
  };

  await chooseSecondDay();
  await expect(map()).toHaveAttribute('data-selected-line', dayOf(THERE_AND_BACK, 2).id);
  await expect(menu).toBeHidden();
  await chooseSecondDay();
  await expect(entries.stop).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  await expect(stops).toHaveCount(1);
  await expect(trip.locators.status).toHaveText(english['trip.did.stopAdded']);
});

staticTest('a closed trip leaves nothing on the map', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const { map, trip, tripMap } = on(page);
  await trip.dayHead(2).click();
  await expect(tripMap.locators.hotels).toHaveCount(2);
  await trip.do.close();
  await expect(tripMap.locators.hotels).toHaveCount(0);
  await expect(tripMap.locators.stops).toHaveCount(0);
  await expect(map()).toHaveAttribute('data-lines', '0');
});
