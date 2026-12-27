import type { Page } from '@playwright/test';
import { PLANNED_ROUTE, expect, json, mockPlan, staticTest } from '../fixtures/api-mocks';
import type { MockPlan } from '../fixtures/api-responses';
import { gate, messagesIn, planRouteFromHere, PLAN_URL } from '../fixtures/planner-journeys';

// The ticked plans on the map beside their list, whatever else happens to them meanwhile.

const english = messagesIn('en');

const plan = (index: number, own: { name: string; route?: MockPlan['route'] }) =>
  mockPlan({
    id: `33333333-3333-4333-8333-33333333333${index}`,
    updatedAt: `2026-07-0${index}T00:00:00.000Z`,
    ...own,
  });

// One saved while no route was found.
const NOWHERE = plan(9, { name: 'Nowhere', route: undefined });
const HARZ = plan(8, { name: 'Harz' });
const TAUNUS = plan(7, { name: 'Taunus' });
const OTHERS = [1, 2, 3, 4, 5].map((index) => plan(index, { name: `Plan ${index}` }));
// The line of the others runs to the south-east.
const NORTHEAST = [
  [48.5, 9.8],
  [48.9, 10.9],
];

staticTest.use({ mockAccount: { tours: [], plans: [NOWHERE, HARZ, TAUNUS, ...OTHERS] } });

/** Counts the plans that are read, and holds back every answer. */
async function holdReads(page: Page) {
  const answer = gate();
  const read: string[] = [];
  await page.route('**/api/v1/plans/*', async (route) => {
    read.push(route.request().url());
    await answer.opened;
    return route.fallback();
  });
  return { answer, read };
}

staticTest('stay ticked when another plan is saved meanwhile', async ({ on, page }) => {
  const { list, map, planCard, planner, plans } = on(page);
  await page.goto('/');
  await on(page).tabs.do.showPlanned();
  await list.do.enterSelectMode();
  await plans.row('Harz').click();
  await planRouteFromHere(page, on);
  await planner.do.setName('Evening ride');
  await planner.do.save();
  await expect(planner.locators.save.status).toHaveText(english['toast.planSaved']);

  await planner.do.close();

  await expect(plans.row('Evening ride')).toBeFocused();
  await expect(planCard()).toBeHidden();
  await expect(list.locators.selection.count).toHaveText('1 selected');
  await expect(map()).toHaveAttribute('data-lines', '1');
  await page.keyboard.press('Escape');
  await expect(list.locators.selection.bar).toBeHidden();
  for (const name of ['Harz', 'Evening ride']) {
    await plans.row(name).click();
    await expect(planCard.locators.name).toHaveText(name);
  }
});

staticTest('have their new line once one was changed', async ({ on, page }) => {
  const { list, map, planner, plans } = on(page);
  await page.route(PLAN_URL, (route) =>
    json(route, { body: { ...PLANNED_ROUTE, points: NORTHEAST } }),
  );
  await page.goto('/');
  await plans.do.open('Harz');
  await planner.do.reverse();
  await expect(planner.locators.result.root).toBeVisible();
  await planner.do.close();
  await list.do.enterSelectMode();
  await plans.row('Harz').click();
  await expect(map()).toHaveAttribute('data-lines', '1');
  const runsNortheast = async () =>
    (await map.do.lineSpot('north')).x > (await map.do.lineSpot('south')).x;
  expect(await runsNortheast()).toBe(false);
  await planner.do.open();
  await planner.do.save();
  await expect(planner.locators.save.status).toHaveText(english['toast.planSaved']);

  await planner.do.close();

  await expect(map()).toHaveAttribute('data-lines', '1');
  await expect.poll(runsNortheast).toBe(true);
});

staticTest('have the numbers of the list on the map', async ({ on, page }) => {
  const { list, map, plans } = on(page);
  const number = plans.gestures('Taunus').locators.number;
  await page.goto('/');
  await on(page).tabs.do.showPlanned();
  await list.do.enterSelectMode();
  await plans.row(NOWHERE.name).click();
  await plans.row('Taunus').click();
  await expect(number).toHaveText('2');
  await expect(map.locators.discs).toHaveText(['2']);

  await plans.row(NOWHERE.name).click();

  await expect(number).toHaveText('1');
  await expect(map.locators.discs).toHaveText(['1']);
});

staticTest('are read no longer once the selection has ended', async ({ on, page }) => {
  const { list, map, plans } = on(page);
  const { answer, read } = await holdReads(page);
  await page.goto('/');
  await on(page).tabs.do.showPlanned();
  await list.do.enterSelectMode();
  await page.keyboard.press('Control+a');
  await expect(list.locators.selection.count).toHaveText('8 selected');
  await expect.poll(() => read).toHaveLength(6);

  await list.do.cancelSelect();
  await list.do.enterSelectMode();
  await plans.row('Harz').click();
  await expect.poll(() => read).toHaveLength(7);
  answer.open();

  await expect(map()).toHaveAttribute('data-lines', '1');
  expect(read).toHaveLength(7);
});

staticTest('are read when their turn comes only if still ticked', async ({ on, page }) => {
  const { list, map, plans } = on(page);
  const { answer, read } = await holdReads(page);
  await page.goto('/');
  await on(page).tabs.do.showPlanned();
  await list.do.enterSelectMode();
  await page.keyboard.press('Control+a');
  await expect.poll(() => read).toHaveLength(6);
  const last = plans.locators.rows.last();
  await last.click();
  answer.open();
  await expect.poll(() => read).toHaveLength(7);
  await expect(map()).toHaveAttribute('data-lines', '6');

  await last.click();

  await expect(map()).toHaveAttribute('data-lines', '7');
  expect(read).toHaveLength(8);
});

staticTest('are not read again for the next selection', async ({ on, page }) => {
  const { list, map, plans } = on(page);
  const { answer, read } = await holdReads(page);
  answer.open();
  await page.goto('/');
  await on(page).tabs.do.showPlanned();
  const selectBoth = async () => {
    await list.do.enterSelectMode();
    await plans.row('Harz').click();
    await plans.row('Taunus').click();
    await expect(map()).toHaveAttribute('data-lines', '2');
  };
  await selectBoth();
  expect(read).toHaveLength(2);

  await list.do.cancelSelect();
  await expect(map()).toHaveAttribute('data-lines', '0');
  await selectBoth();

  expect(read).toHaveLength(2);
});

staticTest(
  'are in view where they run once changed between two selections',
  async ({ on, page }) => {
    const { list, map, planner, plans } = on(page);
    const farNorth = [
      [53.1, 9.8],
      [53.3, 10.1],
      [53.5, 10.2],
    ];
    await page.route(PLAN_URL, (route) =>
      json(route, { body: { ...PLANNED_ROUTE, points: farNorth } }),
    );
    await page.goto('/');
    await on(page).tabs.do.showPlanned();
    const selectHarz = async () => {
      await list.do.enterSelectMode();
      await plans.row('Harz').click();
      await expect(map()).toHaveAttribute('data-lines', '1');
    };
    await selectHarz();
    await list.do.cancelSelect();
    await plans.do.open('Harz');
    await planner.do.reverse();
    await expect(planner.locators.result.root).toBeVisible();
    await planner.do.save();
    await expect(planner.locators.save.status).toHaveText(english['toast.planSaved']);
    await planner.do.close();

    await selectHarz();

    await expect(map()).toHaveAttribute('data-line-points', String(farNorth.length));
    await map.do.settle();
    expect(await map.do.paintedPixels()).toBeGreaterThan(0);
  },
);

staticTest.describe('with a long route', () => {
  const LONG = plan(6, {
    name: 'Long',
    route: {
      ...PLANNED_ROUTE,
      points: Array.from({ length: 5000 }, (_, index) => [
        48 + index / 5000,
        9.5 + Math.sin(index / 300) / 5,
      ]),
    },
  });
  staticTest.use({ mockAccount: { tours: [], plans: [LONG] } });

  staticTest('are drawn with as few points as keep its shape', async ({ on, page }) => {
    const { list, map, plans } = on(page);
    await page.goto('/');
    await on(page).tabs.do.showPlanned();
    await list.do.enterSelectMode();

    await plans.row('Long').click();

    await expect(map()).toHaveAttribute('data-lines', '1');
    await expect(map()).toHaveAttribute('data-line-points', '400');
  });
});
