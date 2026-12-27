import type { Page } from '@playwright/test';
import { expect, json, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import { FAILED } from '../fixtures/api-responses';
import {
  gate,
  messagesIn,
  planRoute,
  planRouteFromHere,
  type On,
} from '../fixtures/planner-journeys';
import { boxOf } from '../geometry';

// The sidebar's two lists: planned rides and done ones.

const english = messagesIn('en');

const PLAN = mockPlan({ id: '33333333-3333-4333-8333-333333333333', name: 'Swabian Alb' });
const ALPINE = mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Alpine Loop' });
const COASTAL = mockTour({ id: '22222222-2222-4222-8222-222222222222', name: 'Coastal Run' });

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 720 };

async function expectShown(page: Page, { on, tab }: { on: On; tab: 'planned' | 'done' }) {
  const { planned, done, panels } = on(page).tabs.locators;
  const isPlanned = tab === 'planned';
  await expect(planned).toHaveAttribute('aria-selected', String(isPlanned));
  await expect(done).toHaveAttribute('aria-selected', String(!isPlanned));
  await expect(panels.planned).toBeVisible({ visible: isPlanned });
  await expect(panels.done).toBeVisible({ visible: !isPlanned });
}

staticTest.use({ mockAccount: { tours: [ALPINE, COASTAL], plans: [PLAN] } });

staticTest.describe('the tabs', () => {
  staticTest('start with the done tours and count both lists', async ({ on, page }) => {
    const { locators } = on(page).tabs;
    await page.goto('/');

    await expectShown(page, { on, tab: 'done' });
    await expect(locators.planCount).toHaveText('1');
    await expect(on(page).list.locators.count).toHaveText('2');
    await expect(on(page).list.locators.rows).toHaveCount(2);
    await expect(on(page).tabs()).toHaveRole('tablist');
    await expect(on(page).tabs()).toHaveAccessibleName(english['sidebar.myTours']);
    for (const { tab, panel, name } of [
      {
        tab: locators.planned,
        panel: locators.panels.planned,
        name: `${english['sidebar.tabPlanned']} 1`,
      },
      { tab: locators.done, panel: locators.panels.done, name: `${english['sidebar.tabDone']} 2` },
    ]) {
      await tab.click();
      await expect(tab).toHaveRole('tab');
      await expect(tab).toHaveAccessibleName(name);
      await expect(panel).toHaveRole('tabpanel');
      await expect(panel).toHaveAccessibleName(name);
    }
  });

  staticTest('move with the arrow keys, Home and End', async ({ on, page }) => {
    const { planned, done, panels } = on(page).tabs.locators;
    await page.goto('/');
    await expect(on(page).list.locators.rows).toHaveCount(2);
    await done.focus();

    for (const { key, tab } of [
      { key: 'ArrowRight', tab: 'planned' },
      { key: 'ArrowRight', tab: 'done' },
      { key: 'ArrowLeft', tab: 'planned' },
      { key: 'ArrowLeft', tab: 'done' },
      { key: 'Home', tab: 'planned' },
      { key: 'Home', tab: 'planned' },
      { key: 'End', tab: 'done' },
      { key: 'ArrowDown', tab: 'done' },
    ] as const) {
      await page.keyboard.press(key);
      await expect(tab === 'planned' ? planned : done).toBeFocused();
      await expectShown(page, { on, tab });
    }

    // One stop for both tabs, then what works on both lists, then the panel and what is in it.
    await page.keyboard.press('Home');
    await page.keyboard.press('Tab');
    await expect(on(page).list.locators.buttons.sortMenu).toBeFocused();
    await on(page).search.locators.filters.last().focus();
    await page.keyboard.press('Tab');
    await expect(panels.planned).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(on(page).plans.row(PLAN.name)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(on(page).search.locators.filters.last()).toBeFocused();
  });

  staticTest('stay in place', async ({ on, page }) => {
    const { planned, done } = on(page).tabs.locators;
    await page.goto('/');
    await expect(on(page).list.locators.rows).toHaveCount(2);
    const before = await boxOf(planned);
    const beside = await boxOf(done);

    await on(page).tabs.do.showPlanned();

    expect(await boxOf(planned)).toEqual(before);
    expect(await boxOf(done)).toEqual(beside);
  });

  staticTest('leave no trace: not in the URL, not after a reload', async ({ on, page }) => {
    await page.goto('/');
    const { href } = new URL(page.url());

    await on(page).tabs.do.showPlanned();
    expect(page.url()).toBe(href);
    await page.reload();

    await expectShown(page, { on, tab: 'done' });
  });

  staticTest('are for signed-in riders and start over with each', async ({ on, page }) => {
    await page.goto('/');
    await on(page).tabs.do.showPlanned();

    await on(page).main.do.logout();
    await expect(on(page).main.locators.authPrompt).toBeVisible();
    await expect(on(page).tabs()).toBeHidden();
    await expect(on(page).plans()).toBeHidden();
    await on(page).main.locators.buttons.login.click();

    await expectShown(page, { on, tab: 'done' });
  });
});

staticTest.describe('the controls above both tabs', () => {
  staticTest('stay where they are; only the map filter goes', async ({ on, page }) => {
    const { locators } = on(page).list;
    const controls = [
      locators.search,
      locators.buttons.sortMenu,
      locators.buttons.selectMode,
      on(page).main.locators.buttons.stats,
    ];
    const boxes = () => Promise.all(controls.map(boxOf));
    await page.goto('/');
    await expect(locators.rows).toHaveCount(2);
    await expect(locators.filterInView.toggle).toBeVisible();
    const before = await boxes();

    await on(page).tabs.do.showPlanned();

    expect(await boxes()).toEqual(before);
    await expect(locators.filterInView.toggle).toBeHidden();
    expect((await boxOf(on(page).tabs())).y).toBeLessThan((await boxOf(locators.search)).y);

    await page.setViewportSize({ width: 360, height: 640 });
    const tabs = await boxOf(on(page).tabs());
    expect((await boxOf(locators.buttons.sortMenu)).y, 'one line').toBeLessThan(
      tabs.y + tabs.height,
    );
  });

  staticTest('give way to a selection, and come back without it', async ({ on, page }) => {
    const { selection } = on(page).list.locators;
    await page.goto('/');
    const { planned, done } = on(page).tabs.locators;
    for (const { tab, otherTab, row } of [
      { tab: done, otherTab: planned, row: on(page).list.row(ALPINE.name).locators.content },
      { tab: planned, otherTab: done, row: on(page).plans.row(PLAN.name) },
    ]) {
      await tab.click();
      await on(page).list.do.enterSelectMode();
      await row.click();
      await expect(selection.count).toHaveText('1 selected');

      await expect(otherTab).toBeHidden();
      await on(page).list.do.cancelSelect();
      await otherTab.click();
      await expect(selection.bar).toBeHidden();
      await tab.click();

      await expect(selection.bar).toBeHidden();
      await expect(row).toHaveRole('button');
      await on(page).list.do.enterSelectMode();
      await expect(selection.count).toHaveText('0 selected');
      await on(page).list.do.cancelSelect();
    }
  });
});

staticTest.describe('the planned tab', () => {
  staticTest('says that the plans are on their way', async ({ on, page }) => {
    const answer = gate();
    await page.route('**/api/v1/plans', async (route) => {
      await answer.opened;
      return route.fallback();
    });
    const { loading, empty, rows } = on(page).plans.locators;
    await page.goto('/');
    await on(page).tabs.do.showPlanned();

    await expect(loading).toBeVisible();
    await expect(empty).toBeHidden();
    await expect(on(page).tabs.locators.planCount).toBeHidden();
    answer.open();

    await expect(rows).toHaveCount(1);
    await expect(loading).toBeHidden();
  });

  staticTest('stays when its plan is closed again', async ({ on, page }) => {
    await page.goto('/');
    await on(page).plans.do.open(PLAN.name);

    await on(page).planner.do.close();

    await expectShown(page, { on, tab: 'planned' });
    await expect(on(page).planCard.locators.name).toBeFocused();
    await on(page).planCard.do.close();
    await expect(on(page).plans.row(PLAN.name)).toBeFocused();
  });

  staticTest('follows a saved plan, even over an open tour', async ({ on, page }) => {
    await page.goto('/');
    await on(page).list.row(ALPINE.name).do.click();
    await expect(on(page).detail.locators.name).toHaveText(ALPINE.name);
    await planRouteFromHere(page, on);

    await on(page).planner.do.save();
    await expect(on(page).planner.locators.save.status).toHaveText(english['toast.planSaved']);
    await on(page).planner.do.close();

    await expectShown(page, { on, tab: 'planned' });
    await expect(on(page).plans.locators.rows).toHaveCount(2);
    // The tour from before is back beside it; closed, it leaves the focus in the sidebar.
    await expect(on(page).detail.locators.name).toHaveText(ALPINE.name);
    await on(page).detail.do.close();
    await expect(on(page).tabs.locators.planned).toBeFocused();
  });

  staticTest('follows a save closed before its answer', async ({ on, page }) => {
    const answer = gate();
    await page.route('**/api/v1/plans', async (route) => {
      if (route.request().method() === 'POST') await answer.opened;
      return route.fallback();
    });
    await planRoute(page, on);
    await on(page).planner.do.save();
    await on(page).planner.do.close();

    await expectShown(page, { on, tab: 'planned' });
    answer.open();
    await expect(on(page).plans.locators.rows).toHaveCount(2);
  });
});

staticTest.describe('the done tab', () => {
  staticTest('stays when a planner opened from it closes unsaved', async ({ on, page }) => {
    await planRoute(page, on);

    await on(page).planner.do.close();

    await expect(on(page).planner.locators.offer).toHaveText(english['planner.resume']);
    await expectShown(page, { on, tab: 'done' });
  });

  staticTest('comes with a tour opened by its link', async ({ on, page }) => {
    const answer = gate();
    await page.route('**/api/v1/tours', async (route) => {
      await answer.opened;
      return route.fallback();
    });
    await page.goto(`/#/tour/${ALPINE.id}`);
    await on(page).tabs.do.showPlanned();

    answer.open();

    await expect(on(page).detail.locators.name).toHaveText(ALPINE.name);
    await expectShown(page, { on, tab: 'done' });
  });
});

for (const { layout, viewport } of [
  { layout: 'desktop', viewport: DESKTOP },
  { layout: 'phone', viewport: PHONE },
]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    staticTest.describe(`accessible on a ${layout} in ${colorScheme} mode`, () => {
      staticTest.use({ viewport, colorScheme });
      const state = (name: string) => `${name}, ${layout}, ${colorScheme}`;

      staticTest('with plans', async ({ on, page }) => {
        await page.goto('/');
        await expect(on(page).list.locators.rows).toHaveCount(2);
        await on(page).a11y.check(state('done tab'));

        await on(page).tabs.do.showPlanned();
        await expect(on(page).plans.locators.rows).toHaveCount(1);
        await on(page).a11y.check(state('planned tab'));
      });

      staticTest.describe('without plans', () => {
        staticTest.use({ mockAccount: { tours: [ALPINE], plans: [] } });

        staticTest('and says how to make one', async ({ on, page }) => {
          await page.goto('/');
          await on(page).tabs.do.showPlanned();

          const { empty, buttons } = on(page).plans.locators;
          await expect(empty).toContainText(english['plans.empty']);
          await expect(on(page).tabs.locators.planCount).toHaveText('0');
          await on(page).a11y.check(state('planned tab, empty'));
          await buttons.first.click();
          await expect(on(page).planner()).toBeVisible();
        });
      });

      staticTest.describe('when they do not load', () => {
        staticTest.use({ allowedConsoleErrors: { matching: [/status of 500 .*\/plans/] } });

        staticTest('and says so on both tabs', async ({ on, page }) => {
          await page.route('**/api/v1/plans', (route) =>
            json(route, { status: 500, body: FAILED }),
          );
          await page.goto('/');
          await expect(on(page).tabs.locators.failedMark).toBeVisible();
          await on(page).a11y.check(state('done tab, plans not loaded'));

          await on(page).tabs.do.showPlanned();
          await expect(on(page).plans.locators.buttons.retry).toBeVisible();
          await on(page).a11y.check(state('planned tab, not loaded'));
        });
      });
    });
  }
}

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: PHONE, hasTouch: true });

  staticTest('the map opens from either tab and closes to it', async ({ on, page }) => {
    await page.goto('/');
    await on(page).tabs.do.showPlanned();

    await on(page).places.do.showMap();
    await expect(on(page).map()).toBeVisible();
    await page.goBack();

    await expect(on(page).map()).toBeHidden();
    await expectShown(page, { on, tab: 'planned' });
  });
});
