import type { Page } from '@playwright/test';
import { PLANNED_ROUTE, expect, json, staticTest } from '../fixtures/api-mocks';
import {
  DESTINATION,
  PLAN_URL,
  START,
  VIA,
  gate,
  openPlanner,
  openVillages,
  planOf,
  sentWishes,
  villages,
  type Wish,
} from '../fixtures/planner-journeys';
import { boxOf } from '../geometry';

// Ctrl+Z takes back the last change of the stops, whatever it was.

const UNDO = 'Control+z';
// Longer than any notice with an Undo stays.
const PAST_NOTICE_MS = 7000;

staticTest('takes back each change of the stops, the newest first', async ({ on, page }) => {
  await page.clock.install();
  const { locators } = on(page).planner;
  await openPlanner(page, on);
  for (const spot of [START, VIA, DESTINATION]) await on(page).planner.do.tapMap(spot);
  const before = await boxOf(locators.pins.nth(1));
  await on(page).planner.do.dragPin({ index: 1, dx: 60, dy: 0 });
  await expect.poll(async () => (await boxOf(locators.pins.nth(1))).x).toBeGreaterThan(before.x);
  await expect(on(page).main.locators.toasts).toHaveCount(1);
  await on(page).planner.do.tapMap({ x: 0.2, y: 0.8 });
  await expect(locators.stops).toHaveCount(4);
  // The notice was about the drag, which is no longer the last change.
  await expect(on(page).main.locators.toasts).toHaveCount(0);
  await page.clock.runFor(PAST_NOTICE_MS);

  await page.keyboard.press(UNDO);
  await expect(locators.stops).toHaveCount(3);
  expect((await boxOf(locators.pins.nth(1))).x).toBeGreaterThan(before.x);

  await page.keyboard.press(UNDO);
  await expect.poll(async () => (await boxOf(locators.pins.nth(1))).x).toBeCloseTo(before.x, 0);
  await expect(locators.stops).toHaveCount(3);
});

staticTest.describe('in a saved plan', () => {
  staticTest.use({ mockAccount: { tours: [], plans: [planOf(4)] } });

  staticTest('takes back the way round and the order', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openVillages(page, on);
    await locators.stopMains.first().press('ArrowDown');
    await expect(locators.stopPlaces).toHaveText(villages(2, 1, 3, 4));
    await on(page).planner.do.reverse();
    await expect(locators.stopPlaces).toHaveText(villages(4, 3, 1, 2));

    await page.keyboard.press(UNDO);
    await expect(locators.stopPlaces).toHaveText(villages(2, 1, 3, 4));
    await locators.stopMains.nth(1).focus();
    await page.keyboard.press(UNDO);
    await expect(locators.stopPlaces).toHaveText(villages(1, 2, 3, 4));
    await expect(locators.stopMains.nth(1)).toBeFocused();

    // There is nothing left to take back.
    await page.keyboard.press(UNDO);
    await expect(locators.stopPlaces).toHaveText(villages(1, 2, 3, 4));
  });

  staticTest('leaves the keys to a field that is typed in', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openVillages(page, on);
    await on(page).planner.do.reverse();
    await locators.save.name.focus();
    await page.keyboard.type(' in May');

    await page.keyboard.press(UNDO);

    await expect(locators.stopPlaces).toHaveText(villages(4, 3, 2, 1));
  });

  staticTest('the notice takes back its change and no other', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await openVillages(page, on);
    await on(page).planner.do.reverse();
    await on(page).planner.do.removeStop(1);

    await on(page).main.locators.toastActions.click();

    await expect(locators.stopPlaces).toHaveText(villages(4, 3, 2, 1));
    await expect(on(page).main.locators.toasts).toHaveCount(0);
    await page.keyboard.press(UNDO);
    await expect(locators.stopPlaces).toHaveText(villages(1, 2, 3, 4));
  });
});

staticTest.describe('the route', () => {
  staticTest.use({ mockAccount: { tours: [], plans: [planOf(4)] } });

  const STORED = '86 km';
  // Longer than the planner waits before it asks for a route.
  const PAST_DELAY_MS = 2000;

  /** Every calculated route is as long as its number, from 101 km, and comes once `answered` is there. */
  async function answerInTurn(page: Page, answered = Promise.resolve()) {
    let count = 0;
    await page.route(PLAN_URL, async (route) => {
      count += 1;
      const body = { ...PLANNED_ROUTE, distanceKm: 100 + count };
      await answered;
      return json(route, { body });
    });
  }

  staticTest('is there again without asking, however many undos', async ({ on, page }) => {
    await page.clock.install();
    await answerInTurn(page);
    const wishes = sentWishes(page);
    const { busy, result, save } = on(page).planner.locators;
    await openVillages(page, on);
    await expect(result.distance).toHaveText(STORED);
    await on(page).planner.do.reverse();
    await expect(result.distance).toHaveText('101 km');
    await on(page).planner.do.removeStop(1);
    await expect(result.distance).toHaveText('102 km');
    await on(page).planner.do.reverse();

    // The search for the last route has not even begun.
    await page.keyboard.press(UNDO);
    await expect(result.distance).toHaveText('102 km');
    await expect(busy).toBeHidden();
    await page.keyboard.press(UNDO);
    await expect(result.distance).toHaveText('101 km');
    await page.keyboard.press(UNDO);
    await expect(result.distance).toHaveText(STORED);
    await expect(on(page).map()).toHaveAttribute('data-planned-points', '4');
    // The plan is again as it is stored.
    await expect(save.form).toBeVisible();
    await expect(on(page).planner.locators.buttons.save).toBeHidden();

    await page.clock.runFor(PAST_DELAY_MS);
    expect(wishes).toHaveLength(2);
    await expect(result.distance).toHaveText(STORED);
  });

  staticTest('is not replaced by a late answer for the undone stops', async ({ on, page }) => {
    await page.clock.install();
    const answer = gate();
    await answerInTurn(page, answer.opened);
    const wishes = sentWishes(page);
    const { busy, result, stopPlaces } = on(page).planner.locators;
    await openVillages(page, on);
    await on(page).planner.do.reverse();
    await expect.poll(() => wishes).toHaveLength(1);

    await page.keyboard.press(UNDO);
    await expect(busy).toBeHidden();
    await expect(result.distance).toHaveText(STORED);
    const late = page.waitForResponse(PLAN_URL);
    answer.open();
    await (await late).finished();
    await page.clock.runFor(PAST_DELAY_MS);

    await expect(stopPlaces).toHaveText(villages(1, 2, 3, 4));
    await expect(result.distance).toHaveText(STORED);
    expect(wishes).toHaveLength(1);
  });

  staticTest('of a change after the undo is its own', async ({ on, page }) => {
    const answer = gate();
    await answerInTurn(page, answer.opened);
    const wishes = sentWishes(page);
    const { busy, result, stopPlaces } = on(page).planner.locators;
    await openVillages(page, on);
    await on(page).planner.do.reverse();
    await expect.poll(() => wishes).toHaveLength(1);
    await page.keyboard.press(UNDO);
    await expect(stopPlaces).toHaveText(villages(1, 2, 3, 4));
    await on(page).planner.do.removeStop(1);
    await expect(busy).toBeVisible();

    answer.open();

    await expect(result.distance).toHaveText('102 km');
    expect(wishes.map(({ stops }) => stops.length)).toEqual([4, 3]);
  });

  staticTest('is calculated anew once the settings are others', async ({ on, page }) => {
    await answerInTurn(page);
    const wishes = sentWishes(page);
    const { result, stopPlaces, title } = on(page).planner.locators;
    await openVillages(page, on);
    await on(page).planner.do.reverse();
    await on(page).planner.do.limitMotorway(5);
    await expect(result.distance).toHaveText('101 km');

    await title.focus();
    await page.keyboard.press(UNDO);

    await expect(stopPlaces).toHaveText(villages(1, 2, 3, 4));
    await expect(result.distance).toHaveText('102 km');
    const asked = wishes.map(({ stops, motorwayKm }: Wish) => [stops[0].lat, motorwayKm]);
    expect(asked).toEqual([
      [planOf(4).stops[3].lat, 5],
      [planOf(4).stops[0].lat, 5],
    ]);
  });

  staticTest('is there again once the settings are as they were', async ({ on, page }) => {
    await page.clock.install();
    await answerInTurn(page);
    const wishes = sentWishes(page);
    const { result, title } = on(page).planner.locators;
    await openVillages(page, on);
    await on(page).planner.do.removeStop(1);
    await on(page).planner.do.limitMotorway(5);
    await on(page).planner.do.limitMotorway(20);
    await expect(result.distance).toHaveText('101 km');

    await title.focus();
    await page.keyboard.press(UNDO);

    await expect(result.distance).toHaveText(STORED);
    await page.clock.runFor(PAST_DELAY_MS);
    expect(wishes).toHaveLength(1);
  });

  staticTest('is kept with an unsaved plan when the page goes', async ({ on, page }) => {
    await answerInTurn(page);
    const wishes = sentWishes(page);
    const { result, stopPlaces } = on(page).planner.locators;
    await openVillages(page, on);
    await on(page).planner.do.reverse();
    await expect(result.distance).toHaveText('101 km');
    await on(page).planner.do.removeStop(1);
    await page.keyboard.press(UNDO);
    await expect(result.distance).toHaveText('101 km');

    await page.reload();

    await expect(stopPlaces).toHaveText(villages(4, 3, 2, 1));
    await expect(result.distance).toHaveText('101 km');
    expect(wishes).toHaveLength(1);
  });
});
