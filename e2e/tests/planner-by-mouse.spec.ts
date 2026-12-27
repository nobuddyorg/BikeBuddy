import type { Locator, Page } from '@playwright/test';
import { expect, json, PLANNED_ROUTE, staticTest } from '../fixtures/api-mocks';
import { placesAnswer } from '../fixtures/api-responses';
import { boxOf } from '../geometry';
import {
  PLACES_URL,
  PLAN_URL,
  START,
  gate,
  openPlanner,
  openVillages,
  planOf,
  sentWishes,
  villages,
  type On,
  type Wish,
} from '../fixtures/planner-journeys';

// What the mouse finds on the map while planning on a desktop.

staticTest.use({ mockAccount: { tours: [], plans: [planOf(4)] } });

staticTest.describe('a click on a pin', () => {
  staticTest('selects its stop, and a second one lets go', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openVillages(page, on);

    await on(page).planner.do.clickPin(1);
    await expect(locators.stopMains.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(locators.stopPlaces).toHaveText(villages(1, 2, 3, 4));

    // Another pin is another stop, no new place for the selected one.
    await on(page).planner.do.clickPin(0);
    await expect(locators.stopMains.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(locators.stopMains.nth(1)).toHaveAttribute('aria-pressed', 'false');
    await expect(locators.stopPlaces).toHaveText(villages(1, 2, 3, 4));

    await on(page).planner.do.clickPin(0);
    await expect(locators.selection.root).toBeHidden();
    await expect(locators.stopPlaces).toHaveText(villages(1, 2, 3, 4));
  });

  staticTest('is none at the end of a drag', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openVillages(page, on);

    await on(page).planner.do.dragPin({ index: 1, dx: 40, dy: 0 });

    await expect(locators.stopPlaces.nth(1)).not.toHaveText('Village 2');
    await expect(locators.stops).toHaveCount(4);
    await expect(locators.selection.root).toBeHidden();
  });
});

staticTest('while a pin is held, Ctrl+Z takes back no older change', async ({ on, page }) => {
  const { stopPlaces } = on(page).planner.locators;
  await openVillages(page, on);
  await on(page).planner.do.reverse();
  await on(page).planner.do.holdPin({ index: 1, dx: 40, dy: 0 });

  await page.keyboard.press('Control+z');
  await expect(stopPlaces).toHaveText(villages(4, 3, 2, 1));
  await page.mouse.up();

  await expect(stopPlaces.nth(1)).not.toHaveText('Village 3');
  await page.keyboard.press('Control+z');
  await expect(stopPlaces).toHaveText(villages(4, 3, 2, 1));
});

staticTest.describe('pointing', () => {
  const POINTED = /\bpointed\b/;

  async function expectOnlyPointed(all: Locator, index: number) {
    for (const [at, each] of (await all.all()).entries()) {
      if (at === index) await expect(each).toHaveClass(POINTED);
      else await expect(each).not.toHaveClass(POINTED);
    }
  }

  staticTest('at a stop marks its pin, and at a pin its stop', async ({ on, page }) => {
    const { pins, stops, title } = on(page).planner.locators;
    await openVillages(page, on);

    await on(page).planner.do.pointAtStop(1);
    await expectOnlyPointed(pins, 1);

    await on(page).planner.do.pointAtPin(2);
    await expectOnlyPointed(stops, 2);
    await expect(pins.nth(1)).not.toHaveClass(POINTED);

    await title.hover();
    await expect(stops.nth(2)).not.toHaveClass(POINTED);
  });

  staticTest('by keyboard marks the pin too', async ({ on, page }) => {
    const { pins, stopMains } = on(page).planner.locators;
    await openVillages(page, on);
    await stopMains.first().focus();

    await page.keyboard.press('ArrowDown');

    await expect(stopMains.nth(1)).toBeFocused();
    await expectOnlyPointed(pins, 1);
  });

  staticTest('at a pin names its place, once that is known', async ({ on, page }) => {
    const { pins, stopPlaces } = on(page).planner.locators;
    const known = gate();
    await page.route(PLACES_URL, async (route) => {
      await known.opened;
      const place = { name: 'Remagen', detail: '', lat: 50.58, lon: 7.23 };
      return json(route, { body: placesAnswer([place]) });
    });
    await openPlanner(page, on);
    await on(page).planner.do.tapMap(START);
    const coordinates = await stopPlaces.first().textContent();
    await expect(pins.first()).toHaveAttribute('title', `Start: ${coordinates}`);

    known.open();

    await expect(pins.first()).toHaveAttribute('title', 'Start: Remagen');
  });

  staticTest('at a stop while the planner closes leaves nothing behind', async ({ on, page }) => {
    await openVillages(page, on);
    await on(page).planner.do.pointAtStop(1);

    await page.keyboard.press('Escape');
    await expect(on(page).planner()).toBeHidden();
    await on(page).map().hover();

    await expect(on(page).planner.locators.pins).toHaveCount(0);
  });
});

staticTest.describe('the line of the route', () => {
  const WEST = { x: 0.2, y: 0.5 };
  const MIDDLE = { x: 0.5, y: 0.5 };
  const EAST = { x: 0.8, y: 0.5 };
  const NORTH = { x: 0.5, y: 0.2 };

  /** A route that is a straight line between its stops. */
  async function planStraight(page: Page, on: On) {
    await page.route(PLAN_URL, (route) => {
      const { stops } = route.request().postDataJSON() as Wish;
      const points = stops.map(({ lat, lon }) => [lat, lon]);
      return json(route, { body: { ...PLANNED_ROUTE, points } });
    });
    await openPlanner(page, on);
    await on(page).planner.do.tapMap(WEST);
    await on(page).planner.do.tapMap(EAST);
    await expect(on(page).map()).toHaveAttribute('data-planned-points', '2');
  }

  staticTest('is dragged to a new stop, and Ctrl+Z puts it back', async ({ on, page }) => {
    const wishes = sentWishes(page);
    const { lineDot, pins, stops, stopStatus } = on(page).planner.locators;
    await planStraight(page, on);
    const start = await boxOf(pins.first());
    const before = wishes.length;

    await on(page).planner.do.dragMap({ from: MIDDLE, to: NORTH });

    await expect(stops).toHaveCount(3);
    await expect(stopStatus).toContainText('added: Stop 2.');
    await expect(on(page).map()).toHaveAttribute('data-planned-points', '3');
    // The new stop is where the mouse let go, and the map did not move with it.
    const [map, pin] = [await boxOf(on(page).map()), await boxOf(pins.nth(1))];
    expect(pin.x + pin.width / 2).toBeCloseTo(map.x + map.width * NORTH.x, -1);
    expect(pin.y + pin.height / 2).toBeCloseTo(map.y + map.height * NORTH.y, -1);
    expect(await boxOf(pins.first())).toEqual(start);
    expect(wishes).toHaveLength(before + 1);
    await expect(lineDot).toHaveCount(0);

    await page.keyboard.press('Control+z');
    await expect(stops).toHaveCount(2);
  });

  staticTest('leaves a selected stop where it is', async ({ on, page }) => {
    const { selection, stopPlaces, stops } = on(page).planner.locators;
    await planStraight(page, on);
    const last = (await stopPlaces.last().textContent()) ?? '';
    await on(page).planner.do.selectStop(1);

    await on(page).planner.do.dragMap({ from: MIDDLE, to: NORTH });

    await expect(stops).toHaveCount(3);
    await expect(stopPlaces.last()).toHaveText(last);
    await expect(selection.root).toBeHidden();
  });

  staticTest('goes back with Escape, and can be clicked as before', async ({ on, page }) => {
    const { lineDot, stops, stopStatus } = on(page).planner.locators;
    await planStraight(page, on);
    await on(page).planner.do.holdMapOver({ from: MIDDLE, to: NORTH });
    await expect(lineDot).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(lineDot).toHaveCount(0);
    await page.mouse.up();
    await expect(on(page).map()).not.toHaveAttribute('data-click-guard');
    await expect(on(page).planner()).toBeVisible();
    await expect(stops).toHaveCount(2);

    await on(page).planner.do.tapMap(MIDDLE);
    await expect(stops).toHaveCount(3);
    await expect(stopStatus).toContainText('added: Stop 2.');
  });

  staticTest('goes back when it is let go outside the map', async ({ on, page }) => {
    const wishes = sentWishes(page);
    const { lineDot, stops } = on(page).planner.locators;
    await planStraight(page, on);
    const before = wishes.length;

    for (const to of [
      { x: -0.2, y: 0.5 },
      { x: 0.5, y: -0.04 },
    ]) {
      await on(page).planner.do.dragMap({ from: MIDDLE, to });
      await expect(stops).toHaveCount(2);
      await expect(lineDot).toHaveCount(0);
    }
    expect(wishes).toHaveLength(before);

    await on(page).planner.do.dragMap({ from: MIDDLE, to: NORTH });
    await expect(stops).toHaveCount(3);
  });

  staticTest('while it is held, Ctrl+Z takes no stop away under it', async ({ on, page }) => {
    const { stopPlaces, stops } = on(page).planner.locators;
    await planStraight(page, on);
    const [first, last] = await stopPlaces.allTextContents();
    await on(page).planner.do.holdMapOver({ from: MIDDLE, to: NORTH });

    await page.keyboard.press('Control+z');
    await expect(stops).toHaveCount(2);
    await page.mouse.up();

    await expect(stops).toHaveCount(3);
    await expect(stopPlaces.first()).toHaveText(first);
    await expect(stopPlaces.last()).toHaveText(last);
    await page.keyboard.press('Control+z');
    await expect(stopPlaces).toHaveText([first, last]);
  });

  staticTest('beside it the mouse still moves the map', async ({ on, page }) => {
    const { pins, stops } = on(page).planner.locators;
    await planStraight(page, on);
    const start = await boxOf(pins.first());

    await on(page).planner.do.dragMap({ from: NORTH, to: MIDDLE });

    await expect.poll(async () => (await boxOf(pins.first())).y).toBeGreaterThan(start.y + 50);
    await expect(stops).toHaveCount(2);
  });
});
