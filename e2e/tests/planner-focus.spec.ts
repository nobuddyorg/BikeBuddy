import type { Locator } from '@playwright/test';
import { expect, json, mockPlan, staticTest } from '../fixtures/api-mocks';
import { FAILED } from '../fixtures/api-responses';
import { START, VIA, gate, messagesIn, openPlanner } from '../fixtures/planner-journeys';
import { boxOf } from '../geometry';
import { contrastOf, luminancesAcross } from '../pixels';

// By keyboard and screen reader the planner is a list of steps: each leaves the rider beside what
// it changed, and says what it did.

const english = messagesIn('en');
// WCAG 1.4.11: what marks a focus or a control.
const AA_NON_TEXT = 3;

const LONG = mockPlan({
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Nine villages',
  stops: Array.from({ length: 9 }, (_, index) => ({
    lat: 48.5 + index * 0.05,
    lon: 9.5 + (index % 3) * 0.1,
    name: `Village ${index + 1}`,
  })),
});

const buttonsOf = (stop: Locator) => stop.getByRole('button');

staticTest.use({ mockAccount: { tours: [], plans: [LONG] } });

// `centred` leaves the places used clear of the selection's bar and of the figures.
for (const { layout, viewport, centred } of [
  { layout: 'a low desktop window', viewport: { width: 1280, height: 640 }, centred: 7 },
  { layout: 'a phone', viewport: { width: 390, height: 900 }, centred: 7 },
]) {
  staticTest.describe(`a long list of stops in ${layout}`, () => {
    staticTest.use({ viewport });

    staticTest('stays where it is while a stop is moved or removed', async ({ on, page }) => {
      const { locators } = on(page).planner;
      await page.goto('/');
      await on(page).plans.do.open(LONG.name);
      await locators.stops.nth(centred).scrollIntoViewIfNeeded();
      const before = await boxOf(locators.stops.nth(6));

      await on(page).planner.do.moveStopUp(7);

      await expect(locators.stopPlaces.nth(6)).toHaveText('Village 8');
      await expect(locators.stopMains.nth(6)).toBeFocused();
      expect((await boxOf(locators.stops.nth(6))).y).toBeCloseTo(before.y, 0);

      await on(page).planner.do.removeStop(7);

      await expect(locators.stops).toHaveCount(8);
      await expect(buttonsOf(locators.stops.nth(7)).last()).toBeFocused();
      expect((await boxOf(locators.stops.nth(6))).y).toBeCloseTo(before.y, 0);

      await on(page).planner.do.removeStop(7);
      await expect(buttonsOf(locators.stops.nth(6)).last()).toBeFocused();
      await on(page).planner.do.moveStopUp(1);
      await expect(locators.stopMains.first()).toBeFocused();
    });
  });
}

staticTest.describe('a long list of plans on a phone', () => {
  const PLANS = Array.from({ length: 14 }, (_, index) =>
    mockPlan({
      id: `33333333-3333-4333-8333-${String(index).padStart(12, '0')}`,
      name: `Ride ${index}`,
    }),
  );
  staticTest.use({
    viewport: { width: 390, height: 844 },
    mockAccount: { tours: [], plans: PLANS },
  });

  staticTest('has the focus on the plan just closed, where it was', async ({ on, page }) => {
    await page.goto('/');
    await on(page).tabs.do.showPlanned();
    const row = on(page).plans.locators.rows.last();
    await row.scrollIntoViewIfNeeded();
    const before = await boxOf(row);
    await row.click();
    await expect(on(page).planner()).toBeVisible();

    await on(page).planner.do.close();

    await expect(row).toBeFocused();
    await expect.poll(async () => (await boxOf(row)).y).toBeCloseTo(before.y, 0);
  });

  staticTest('has a plan in view that its save moved to the top', async ({ on, page }) => {
    await page.goto('/');
    await on(page).tabs.do.showPlanned();
    await on(page).plans.locators.rows.last().click();
    await on(page).planner.do.setName('Renamed');
    await on(page).planner.do.save();
    await expect(on(page).planner.locators.title).toHaveText('Renamed');

    await on(page).planner.do.close();

    await expect(on(page).plans.row('Renamed')).toBeFocused();
    // Only the step back in the history takes the page to where it stood.
    await expect.poll(() => page.evaluate(() => history.state === null)).toBe(true);
    await expect(on(page).plans.row('Renamed')).toBeInViewport({ ratio: 1 });
  });
});

for (const { layout, viewport, focused } of [
  { layout: 'a desktop', viewport: { width: 1440, height: 900 }, focused: 'input' },
  // There the field would bring the keyboard up over the map.
  { layout: 'a phone', viewport: { width: 390, height: 844 }, focused: 'title' },
] as const) {
  staticTest(
    `an empty planner on ${layout} has the focus on the ${focused}`,
    async ({ on, page }) => {
      const { search, title } = on(page).planner.locators;
      await page.setViewportSize(viewport);

      await openPlanner(page, on);

      await expect({ input: search.input, title }[focused]).toBeFocused();
    },
  );
}

staticTest('the tenth stop is announced with the limit', async ({ on, page }) => {
  const { locators } = on(page).planner;
  await page.goto('/');
  await on(page).plans.do.open(LONG.name);
  await locators.buttons.addMapCentre.focus();

  await page.keyboard.press('Enter');

  await expect(locators.stops).toHaveCount(10);
  await expect(buttonsOf(locators.stops.last()).first()).toBeFocused();
  await expect(locators.stopStatus).toContainText('added: Destination.');
  await expect(locators.stopStatus).toContainText(english['planner.full']);
  await expect(locators.stopStatus).toHaveRole('status');
});

staticTest('a found place is announced with its part in the route', async ({ on, page }) => {
  const { locators } = on(page).planner;
  await openPlanner(page, on);

  await on(page).planner.do.searchPlace('Rüdesheim');
  await on(page).planner.do.pickPlace(0);
  await expect(locators.stopStatus).toHaveText('Rüdesheim added: Start.');

  await on(page).planner.do.searchPlace('Rüdesheim');
  await on(page).planner.do.pickPlace(1);
  await expect(locators.stopStatus).toHaveText('Rüdesheim am Rhein added: Destination.');

  await on(page).planner.do.removeStop(0);
  await expect(locators.stopStatus).toBeEmpty();
});

/** The strongest contrast within the map's edge and around its middle. */
async function marksOn(map: Locator) {
  const row = await luminancesAcross(map, { margin: 0 });
  const middle = Math.floor(row.length / 2);
  const contrastIn = (spots: number[]) => contrastOf(Math.max(...spots), Math.min(...spots));
  return {
    edge: contrastIn(row.slice(0, 8)),
    centre: contrastIn(row.slice(middle - 16, middle + 16)),
  };
}

staticTest('the map by keyboard shows its focus and its centre', async ({ on, page }) => {
  const { locators } = on(page).planner;
  const map = on(page).map();
  await openPlanner(page, on);
  const unfocused = await marksOn(map);
  expect(Math.max(unfocused.edge, unfocused.centre)).toBeLessThan(AA_NON_TEXT);

  // The last control of an empty planner.
  await locators.reportMapError.focus();
  await page.keyboard.press('Tab');

  await expect(map).toBeFocused();
  await expect(map).toHaveRole('region');
  await expect(map).toHaveAccessibleName(english['map.aria']);
  const focused = await marksOn(map);
  expect(focused.edge).toBeGreaterThanOrEqual(AA_NON_TEXT);
  expect(focused.centre).toBeGreaterThanOrEqual(AA_NON_TEXT);

  // On the button it still shows which point will be added.
  await locators.buttons.addMapCentre.focus();
  const beside = await marksOn(map);
  expect(beside.edge).toBeLessThan(AA_NON_TEXT);
  expect(beside.centre).toBeGreaterThanOrEqual(AA_NON_TEXT);
});

staticTest('a click on the map after typing draws no line around it', async ({ on, page }) => {
  await openPlanner(page, on);
  await on(page).planner.do.searchPlace('Rüdesheim');
  await on(page).planner.do.tapMap(START);

  await expect(on(page).map()).toBeFocused();
  await expect(on(page).map()).toHaveCSS('outline-style', 'none');
});

staticTest.describe('on a touch screen', () => {
  staticTest.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  staticTest('a finger on the map brings up no marks for the keyboard', async ({ on, page }) => {
    const { locators } = on(page).planner;
    const map = on(page).map();
    await openPlanner(page, on);
    await on(page).planner.do.touchMap(START);
    await on(page).planner.do.searchPlace('Rüdesheim');
    await on(page).planner.do.touchPlace(0);
    await expect(locators.stops).toHaveCount(2);
    await on(page).map.do.settle();

    // After the typed search, the browser takes the focus on the map for the keyboard's.
    await on(page).planner.do.touchMap(VIA);

    await expect(locators.stops).toHaveCount(3);
    await expect(map).toBeFocused();
    const touched = await marksOn(map);
    expect(Math.max(touched.edge, touched.centre)).toBeLessThan(AA_NON_TEXT);

    // A keyboard at the same device shows them again.
    await page.keyboard.press('ArrowUp');
    expect((await marksOn(map)).edge).toBeGreaterThanOrEqual(AA_NON_TEXT);
  });
});

staticTest('the settings are described by their hints', async ({ on, page }) => {
  const { locators } = on(page).planner;
  await openPlanner(page, on);

  await expect(locators.motorwayLimit).toHaveAccessibleDescription(english['planner.motorwayHint']);
  await expect(locators.curvy).toHaveAccessibleDescription('');
  await on(page).planner.do.close();
  await on(page).plans.do.open(LONG.name);

  await expect(locators.curvy).toBeDisabled();
  await expect(locators.curvy).toHaveAccessibleDescription(english['planner.curvyHint']);
});

staticTest(
  'saving takes one press at a time and leaves the focus in the planner',
  async ({ on, page, planApi }) => {
    const answer = gate();
    let saves = 0;
    await page.route(`**/api/v1/plans/${LONG.id}`, async (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      saves += 1;
      await answer.opened;
      return route.fallback();
    });
    const { save } = on(page).planner.locators.buttons;
    await page.goto('/');
    await on(page).plans.do.open(LONG.name);
    await on(page).planner.do.setName('Eight villages');
    await save.focus();

    await page.keyboard.press('Enter');
    await expect(save).toBeDisabled();
    await expect(save).toBeFocused();
    await page.keyboard.press('Enter');
    answer.open();

    await expect(on(page).planner.locators.save.status).toHaveText(english['toast.planSaved']);
    // Nothing is left to save: the button is gone, and the head of the plan has its focus.
    await expect(save).toBeHidden();
    await expect(on(page).planner.locators.title).toBeFocused();
    expect(saves).toBe(1);
    expect(planApi.stored().map(({ name }) => name)).toEqual(['Eight villages']);
    // Typing makes it untrue.
    await on(page).planner.do.setName('Seven villages');
    await expect(on(page).planner.locators.save.status).toBeEmpty();
    await expect(save).toBeInViewport({ ratio: 1 });
  },
);

staticTest.describe('while the API fails', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of 500 .*\/api\/v1\/plans/] } });

  staticTest('a refused save keeps the focus too', async ({ on, page }) => {
    await page.route(`**/api/v1/plans/${LONG.id}`, (route) =>
      route.request().method() === 'PUT'
        ? json(route, { status: 500, body: FAILED })
        : route.fallback(),
    );
    const { locators } = on(page).planner;
    await page.goto('/');
    await on(page).plans.do.open(LONG.name);
    await on(page).planner.do.setName('Eight villages');
    await locators.buttons.save.focus();

    await page.keyboard.press('Enter');

    await expect(locators.save.error).toHaveText(english['errors.unexpected']);
    await expect(locators.buttons.save).toBeFocused();
  });

  staticTest('plans loaded on a second try take the focus', async ({ on, page }) => {
    let failing = true;
    await page.route('**/api/v1/plans', (route) =>
      failing ? json(route, { status: 500, body: FAILED }) : route.fallback(),
    );
    await page.goto('/');
    await on(page).tabs.do.showPlanned();
    const { buttons } = on(page).plans.locators;
    await buttons.retry.focus();
    await page.keyboard.press('Enter');
    await expect(buttons.retry).toBeFocused();
    failing = false;

    await page.keyboard.press('Enter');

    await expect(on(page).plans.row(LONG.name)).toBeFocused();
  });
});
