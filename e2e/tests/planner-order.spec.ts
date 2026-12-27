import { expect, json, PLANNED_ROUTE, staticTest } from '../fixtures/api-mocks';
import {
  PLAN_URL,
  messagesIn,
  openPlanner,
  openVillages,
  planOf,
  sentWishes,
  villages,
  type Wish,
} from '../fixtures/planner-journeys';
import { boxOf } from '../geometry';

// The stops go into any order: dragged by their grip, or without dragging by arrows and keys.
// A selected stop is replaced by the next place.

const english = messagesIn('en');

staticTest.describe('four stops', () => {
  staticTest.use({ mockAccount: { tours: [], plans: [planOf(4)] } });

  staticTest('are dragged to any place, and the route follows', async ({ on, page }) => {
    const wishes = sentWishes(page);
    const { locators } = on(page).planner;
    await openVillages(page, on);

    await on(page).planner.do.dragStop({ from: 0, to: 2 });

    await expect(locators.stopPlaces).toHaveText(villages(2, 3, 1, 4));
    await expect(locators.stops).toContainText(['Start', 'Stop 2', 'Stop 3', 'Destination']);
    await expect(locators.stopStatus).toHaveText('Village 1 moved: Stop 3.');
    await expect(locators.stopMains.nth(2)).toBeFocused();
    await expect
      .poll(() => wishes.at(-1)?.stops.map(({ lat }) => lat))
      .toEqual([48.55, 48.6, 48.5, 48.65]);

    await on(page).planner.do.dragStop({ from: 3, to: 0 });
    await expect(locators.stopPlaces).toHaveText(villages(4, 2, 3, 1));
    // The release is no press: it does not select the stop.
    await expect(locators.stopMains.first()).toHaveAttribute('aria-pressed', 'false');
  });

  staticTest('a held stop shows where it would land', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openVillages(page, on);
    const second = await boxOf(locators.stops.nth(1));
    const first = await boxOf(locators.stops.first());

    await on(page).planner.do.holdStopOver({ from: 0, to: 3 });

    // In the order of the list, which changes only on release.
    await expect(locators.stops).toContainText(['Destination', 'Start', 'Stop 2', 'Stop 3']);
    await expect.poll(async () => (await boxOf(locators.stops.nth(1))).y).toBeCloseTo(first.y, 0);
    await on(page).a11y.check('a stop held over another place');

    await page.keyboard.press('Escape');

    await expect(on(page).planner()).toBeVisible();
    await expect(locators.stops).toContainText(['Start', 'Stop 2', 'Stop 3', 'Destination']);
    await expect.poll(async () => (await boxOf(locators.stops.nth(1))).y).toBeCloseTo(second.y, 0);
    await on(page).planner.do.releaseStop();
    await expect(locators.stopPlaces).toHaveText(villages(1, 2, 3, 4));
  });

  staticTest('a mouse takes a stop by its name too', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openVillages(page, on);

    await locators.stopPlaces.nth(1).dragTo(locators.stops.last());

    await expect(locators.stopPlaces).toHaveText(villages(1, 3, 4, 2));
  });

  staticTest('move by the arrows of the selected stop', async ({ on, page }) => {
    const { locators } = on(page).planner;
    const { up, down, done, root, text } = locators.selection;
    await openVillages(page, on);
    await expect(locators.stopMains.nth(2)).toHaveAccessibleName(/Stop 3 Village 3/);
    await expect(locators.stopMains.nth(2)).toHaveAccessibleDescription(
      english['planner.orderHint'],
    );
    await expect(root).toBeHidden();

    await on(page).planner.do.selectStop(1);
    // The bar above the list does not cover the stop.
    const bar = await boxOf(on(page).planner.locators.search.input);
    expect((await boxOf(locators.stops.nth(1))).y).toBeGreaterThan(bar.y + bar.height);
    await expect(locators.stopMains.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(text).toContainText('Stop 2');
    await on(page).main.do.scrollToTop();
    await on(page).a11y.check('a selected stop');
    const arrow = await boxOf(down);
    await down.click();
    await expect(locators.stopPlaces).toHaveText(villages(1, 3, 2, 4));
    // It stays where it was pressed.
    expect(await boxOf(down)).toEqual(arrow);
    await down.press('Enter');

    await expect(locators.stopPlaces).toHaveText(villages(1, 3, 4, 2));
    await expect(text).toContainText('Destination');
    // Nothing is below the last stop, so the other arrow takes the focus.
    await expect(down).toBeDisabled();
    await expect(up).toBeFocused();

    await done.click();
    await expect(root).toBeHidden();
    await expect(locators.stopMains.last()).toBeFocused();
    await expect(locators.stopMains.last()).toHaveAttribute('aria-pressed', 'false');
  });

  staticTest('move by the arrow keys', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openVillages(page, on);
    await locators.stopMains.first().focus();

    await page.keyboard.press('ArrowUp');
    await expect(locators.stopPlaces).toHaveText(villages(1, 2, 3, 4));
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');

    await expect(locators.stopPlaces).toHaveText(villages(2, 3, 1, 4));
    await expect(locators.stopMains.nth(2)).toBeFocused();
    await expect(locators.stopStatus).toHaveText('Village 1 moved: Stop 3.');
  });
});

staticTest.describe('a stop chosen by mistake', () => {
  staticTest.use({ mockAccount: { tours: [], plans: [planOf(4)] } });

  staticTest(
    'is replaced by the next place found, and Undo takes it back',
    async ({ on, page }) => {
      const wishes = sentWishes(page);
      const { locators } = on(page).planner;
      await openVillages(page, on);
      await on(page).planner.do.selectStop(1);
      // The next thing is to type the place.
      await expect(locators.search.input).toBeFocused();

      await on(page).planner.do.searchPlace('Rüdesheim');
      await on(page).planner.do.pickPlace(0);

      await expect(locators.stopPlaces).toHaveText([
        'Village 1',
        'Rüdesheim',
        'Village 3',
        'Village 4',
      ]);
      await expect(locators.selection.root).toBeHidden();
      await expect(locators.stopMains.nth(1)).toBeFocused();
      await expect(on(page).main.locators.toasts.last()).toContainText('Stop 2 changed');
      await expect.poll(() => wishes.at(-1)?.stops).toHaveLength(4);

      await page.keyboard.press('Control+z');
      await expect(locators.stopPlaces).toHaveText(villages(1, 2, 3, 4));
    },
  );

  staticTest('is replaced by a tap on the map or its centre', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openVillages(page, on);

    await on(page).planner.do.selectStop(3);
    await on(page).planner.do.tapMap({ x: 0.9, y: 0.9 });
    await expect(locators.stops).toHaveCount(4);
    await expect(locators.stopPlaces.last()).not.toHaveText('Village 4');

    await on(page).planner.do.selectStop(0);
    await expect(locators.buttons.addMapCentre).toHaveText(english['planner.useCentre']);
    await on(page).planner.do.addMapCentre();
    await expect(locators.stops).toHaveCount(4);
    await expect(locators.stopPlaces.first()).not.toHaveText('Village 1');
    await expect(locators.buttons.addMapCentre).toHaveText(english['planner.addCentre']);
  });

  staticTest('Escape lets go of it before it closes the planner', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openVillages(page, on);
    await on(page).planner.do.selectStop(1);

    await page.keyboard.press('Escape');
    await expect(locators.selection.root).toBeHidden();
    await expect(on(page).planner()).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(on(page).planner()).toBeHidden();
  });

  staticTest('comes back to its place after it was removed', async ({ on, page }) => {
    const { locators } = on(page).planner;
    const { toasts } = on(page).main.locators;
    await openVillages(page, on);
    await on(page).planner.do.removeStop(2);
    await on(page).planner.do.removeStop(0);
    await expect(locators.stopPlaces).toHaveText(villages(2, 4));
    // A notice is about the newest change; the keys take back the ones before it as well.
    await expect(toasts).toHaveCount(1);
    await expect(toasts).toContainText('Village 1 removed');

    await page.keyboard.press('Control+z');
    await expect(locators.stopPlaces).toHaveText(villages(1, 2, 4));
    await page.keyboard.press('Control+z');
    await expect(locators.stopPlaces).toHaveText(villages(1, 2, 3, 4));

    // Another plan has nothing to take back.
    await on(page).planner.do.removeStop(0);
    await expect(toasts).toHaveCount(1);
    await on(page).planner.do.startNewPlan();
    await on(page).modal.confirm.do.confirm();
    await expect(locators.stops).toHaveCount(0);
    await expect(toasts).toHaveCount(0);
  });
});

staticTest.describe('a stop on the route', () => {
  staticTest('goes between the two it lies between', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openPlanner(page, on);
    await page.route(PLAN_URL, (route) => {
      const { stops } = route.request().postDataJSON() as Wish;
      const points = stops.map(({ lat, lon }) => [lat, lon]);
      return json(route, { body: { ...PLANNED_ROUTE, points } });
    });
    await on(page).planner.do.tapMap({ x: 0.2, y: 0.5 });
    await on(page).planner.do.tapMap({ x: 0.8, y: 0.5 });
    await expect(on(page).map()).toHaveAttribute('data-planned-points', '2');

    await on(page).planner.do.tapMap({ x: 0.5, y: 0.5 });

    await expect(locators.stops).toHaveCount(3);
    await expect(locators.stopStatus).toContainText('added: Stop 2.');
    // Beside the route it is the new destination.
    await expect(on(page).map()).toHaveAttribute('data-planned-points', '3');
    await on(page).planner.do.tapMap({ x: 0.5, y: 0.8 });
    await expect(locators.stopStatus).toContainText('added: Destination.');
  });
});

staticTest.describe('the other way round', () => {
  staticTest.use({ mockAccount: { tours: [], plans: [planOf(4)] } });

  staticTest('a round trip keeps its start', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openVillages(page, on);

    await on(page).planner.do.reverse();
    await expect(locators.stopPlaces).toHaveText(villages(4, 3, 2, 1));
    await expect(locators.stopStatus).toHaveText(english['planner.reversed']);

    await on(page).planner.do.makeRoundTrip();
    await on(page).planner.do.reverse();
    await expect(locators.stopPlaces).toHaveText(villages(4, 1, 2, 3));
  });
});

staticTest.describe('selecting on a desktop', () => {
  staticTest.use({ mockAccount: { tours: [], plans: [planOf(10)] } });

  staticTest('moves nothing in the list', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await page.setViewportSize({ width: 1440, height: 900 });
    await openVillages(page, on);
    const before = await boxOf(locators.stops.nth(1));

    await on(page).planner.do.selectStop(1);

    await expect(locators.selection.root).toBeInViewport({ ratio: 1 });
    expect(await boxOf(locators.stops.nth(1))).toEqual(before);
    await on(page).planner.do.endSelection();
    expect(await boxOf(locators.stops.nth(1))).toEqual(before);
  });

  staticTest('leaves the last stop in view in a low window', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await page.setViewportSize({ width: 1280, height: 600 });
    await openVillages(page, on);

    await on(page).planner.do.selectStop(9);

    const [last, bar] = [await boxOf(locators.stops.last()), await boxOf(locators.selection.root)];
    expect(last.y + last.height).toBeLessThanOrEqual(bar.y);
    expect(bar.y + bar.height).toBeLessThanOrEqual((await boxOf(locators.outcome)).y + 1);
    await expect(locators.stops.last()).toBeInViewport({ ratio: 1 });
  });
});

staticTest.describe('ten stops on a phone', () => {
  staticTest.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    mockAccount: { tours: [], plans: [planOf(10)] },
  });

  staticTest('a finger on the grip moves the stop, not the page', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openVillages(page, on);

    await on(page).planner.do.touchDragStop({ from: 0, to: 2 });

    await expect(locators.stopPlaces).toHaveText(villages(2, 3, 1, 4, 5, 6, 7, 8, 9, 10));
    await expect(locators.stopMains.nth(2)).toHaveAttribute('aria-pressed', 'false');
  });

  staticTest('a selected stop can be replaced though the list is full', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openVillages(page, on);
    await expect(locators.search.input).toBeDisabled();
    await on(page).planner.do.tapMap({ x: 0.9, y: 0.9 });
    await expect(on(page).main.locators.toasts.last()).toHaveText(english['planner.full']);

    await on(page).planner.do.selectStop(8);

    // Beside the stop, however far down the list that is.
    await expect(locators.stopMains.nth(8)).toBeInViewport({ ratio: 1 });
    await expect(locators.selection.root).toBeInViewport({ ratio: 1 });
    await expect(locators.stopMains.nth(8)).toBeFocused();
    await on(page).planner.do.searchPlace('Rüdesheim');
    await expect(locators.search.places.first()).toBeInViewport({ ratio: 1 });
    await on(page).planner.do.pickPlace(0);
    await expect(locators.stopPlaces.nth(8)).toHaveText('Rüdesheim');
  });

  staticTest('the list scrolls while a stop is held at its edge', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openVillages(page, on);
    await expect(locators.stops.last()).not.toBeInViewport();
    const { x, y } = await boxOf(locators.stopGrips.first());
    await page.mouse.move(x + 20, y + 20);
    await page.mouse.down();

    await page.mouse.move(x + 20, 840, { steps: 5 });

    await expect(locators.stops.first()).toContainText('Destination');
    await expect(locators.stops.last()).toBeInViewport();
    await on(page).planner.do.releaseStop();
    await expect(locators.stopPlaces.last()).toHaveText('Village 1');

    // And back to the top, beneath the map.
    const last = await boxOf(locators.stopGrips.last());
    const map = await boxOf(on(page).map());
    await page.mouse.move(last.x + 20, last.y + 20);
    await page.mouse.down();
    await page.mouse.move(last.x + 20, map.y + map.height, { steps: 5 });
    await expect(locators.stops.last()).toContainText('Start');
    await on(page).planner.do.releaseStop();
    await expect(locators.stopPlaces).toHaveText(villages(1, 2, 3, 4, 5, 6, 7, 8, 9, 10));
  });
});

staticTest.describe('one stop', () => {
  staticTest('has no order, so no grip', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await page.goto('/');
    await on(page).planner.do.open();
    await on(page).planner.do.addMapCentre();

    await expect(locators.stops).toHaveCount(1);
    await expect(locators.stopGrips).toHaveCount(0);
    await expect(locators.buttons.reverse).toBeHidden();
  });
});
