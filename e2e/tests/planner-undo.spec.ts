import { expect, staticTest } from '../fixtures/api-mocks';
import {
  DESTINATION,
  START,
  VIA,
  openPlanner,
  openVillages,
  planOf,
  villages,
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
