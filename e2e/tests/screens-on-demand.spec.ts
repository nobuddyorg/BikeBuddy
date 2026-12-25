import type { Page } from '@playwright/test';
import { expect, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import { gate, messagesIn, planRouteFromHere, type On } from '../fixtures/planner-journeys';

// The planner and some dialogs load once the tours are shown, or with the first tap on their button.

const english = messagesIn('en');
const RHINE = mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Rhine' });
const ALB = mockPlan({ id: '33333333-3333-4333-8333-333333333333', name: 'Swabian Alb' });

staticTest.use({
  allowedConsoleErrors: {
    matching: [/ERR_FAILED .*\/ui\/(planner|uploadModal)\.js/, /dynamically imported module/],
  },
  mockAccount: { tours: [RHINE], plans: [ALB] },
});

const keptPlan = (page: Page) => page.evaluate(() => sessionStorage.getItem('bb-unsaved-plan'));

/** Holds the planner's module back; answers what lets it in, and resolves once it has run. */
async function holdPlanner(page: Page) {
  const held = gate();
  await page.route('**/ui/planner.js', async (route) => {
    await held.opened;
    await route.fallback();
  });
  return async () => {
    held.open();
    await plannerHasRun(page);
  };
}

const plannerHasRun = (page: Page) => page.evaluate((url) => import(url), '/ui/planner.js');

/** Lets the screen's module fail; answers what ends that. */
async function breakModule(page: Page, name: string) {
  const url = `**/ui/${name}.js`;
  await page.route(url, (route) => route.abort());
  // The app shows the failure itself; unhandled, it would end the test.
  await page.addInitScript(() =>
    window.addEventListener('unhandledrejection', (event) => event.preventDefault()),
  );
  return () => page.unroute(url);
}

staticTest('the tours are there before the planner is', async ({ on, page }) => {
  const letPlannerIn = await holdPlanner(page);
  await page.goto('/');
  await expect(on(page).list.row(RHINE.name)()).toBeVisible();

  await on(page).planner.locators.buttons.open.click();
  await expect(on(page).planner()).toBeHidden();
  await letPlannerIn();

  await expect(on(page).planner()).toBeVisible();
});

staticTest('a planner still loading does not open after a sign-out', async ({ on, page }) => {
  const letPlannerIn = await holdPlanner(page);
  await page.goto('/');
  await on(page).planner.locators.buttons.open.click();
  await on(page).main.do.logout();
  await expect(on(page).main.locators.buttons.login).toBeVisible();

  await letPlannerIn();

  await expect(on(page).planner()).toBeHidden();
});

staticTest.describe('a screen that fails to load says so and opens at the next tap', () => {
  staticTest('planner', async ({ on, page }) => {
    const mend = await breakModule(page, 'planner');
    await page.goto('/');
    await on(page).planner.locators.buttons.open.click();
    await expect(on(page).main.locators.toasts).toHaveText(english['toast.unexpectedError']);
    await mend();
    await on(page).planner.do.open();
    await expect(on(page).planner()).toBeVisible();
  });

  staticTest('upload', async ({ on, page }) => {
    const mend = await breakModule(page, 'uploadModal');
    await page.goto('/');
    await on(page).main.locators.buttons.upload.click();
    await expect(on(page).main.locators.toasts).toHaveText(english['toast.unexpectedError']);
    await mend();
    await on(page).main.do.openUpload();
    await expect(on(page).modal.upload()).toBeVisible();
  });
});

staticTest('a kept plan that cannot be shown stays, and so do the tours', async ({ on, page }) => {
  await page.goto('/');
  await planRouteFromHere(page, on);
  const mend = await breakModule(page, 'planner');

  await page.reload();

  await expect(on(page).main.locators.toasts).toContainText(english['toast.unexpectedError']);
  await expect(on(page).list.row(RHINE.name)()).toBeVisible();
  expect(await keptPlan(page)).not.toBeNull();

  await mend();
  await page.reload();
  await expect(on(page).planner.locators.stops).toHaveCount(2);
});

staticTest.describe('a kept plan whose planner failed to load', () => {
  staticTest.beforeEach(async ({ on, page }) => {
    await page.goto('/');
    await planRouteFromHere(page, on);
    const mend = await breakModule(page, 'planner');
    await page.reload();
    await expect(on(page).main.locators.toasts).toContainText(english['toast.unexpectedError']);
    await mend();
  });

  staticTest('is back with the next tap', async ({ on, page }) => {
    await on(page).planner.do.open();

    await expect(on(page).planner.locators.stops).toHaveCount(2);
  });

  staticTest('outlives the loading ahead of the screens', async ({ on, page }) => {
    await page.waitForFunction(() =>
      performance.getEntriesByType('resource').some(({ name }) => name.endsWith('/ui/profile.js')),
    );
    await plannerHasRun(page);

    await page.reload();

    await expect(on(page).planner.locators.stops).toHaveCount(2);
  });
});

staticTest('signing out while a kept plan loads asks first', async ({ on, page }) => {
  await page.goto('/');
  await planRouteFromHere(page, on);
  const letPlannerIn = await holdPlanner(page);
  await page.reload();
  await on(page).main.do.logout();

  await letPlannerIn();

  await expect(on(page).modal.confirm.locators.message).toBeVisible();
  await on(page).modal.confirm.do.dismiss();
  await expect(on(page).main.locators.userMenu).toBeVisible();
  await expect(on(page).planner.locators.stops).toHaveCount(2);
});

staticTest(
  'signing out leaves nothing of a kept plan that cannot be shown',
  async ({ on, page }) => {
    await page.goto('/');
    await planRouteFromHere(page, on);
    await breakModule(page, 'planner');
    await page.reload();
    await expect(on(page).main.locators.toasts).toContainText(english['toast.unexpectedError']);

    await on(page).main.do.logout();

    await expect(on(page).main.locators.buttons.login).toBeVisible();
    expect(await keptPlan(page)).toBeNull();
  },
);

staticTest('a kept plan comes before the tour of a link', async ({ on, page }) => {
  await page.goto('/');
  await planRouteFromHere(page, on);
  const letPlannerIn = await holdPlanner(page);
  // Another query, as a new hash alone loads no page.
  await page.goto(`/?sort=name#/tour/${RHINE.id}`);
  await expect(on(page).main.locators.userMenu).toBeVisible();

  await letPlannerIn();

  await expect(on(page).planner.locators.stops).toHaveCount(2);
  await expect(on(page).list.row(RHINE.name)()).toHaveCount(1);
  await on(page).planner.do.close();
  await expect(on(page).detail()).toBeHidden();
});

staticTest.describe('a saved plan tapped before the planner is there', () => {
  for (const { name, turnAway } of [
    {
      name: 'stays closed when the rider has turned to the done tours',
      turnAway: (page: Page, on: On) => on(page).tabs.do.showDone(),
    },
    {
      name: 'stays closed behind a dialog opened meanwhile',
      turnAway: (page: Page, on: On) => on(page).main.do.openHelp(),
    },
  ]) {
    staticTest(name, async ({ on, page }) => {
      const letPlannerIn = await holdPlanner(page);
      await page.goto('/');
      await on(page).plans.do.pick(ALB.name);
      await turnAway(page, on);

      await letPlannerIn();

      await expect(on(page).plans.row(ALB.name)).not.toHaveAttribute('aria-busy');
      await expect(on(page).planner()).toBeHidden();
    });
  }

  staticTest('makes way for a new plan begun with the next tap', async ({ on, page }) => {
    const answer = gate();
    const letPlannerIn = await holdPlanner(page);
    await page.route(`**/api/v1/plans/${ALB.id}`, async (route) => {
      await answer.opened;
      await route.fallback();
    });
    await page.goto('/');
    await on(page).plans.do.pick(ALB.name);
    await on(page).planner.locators.buttons.open.click();
    await letPlannerIn();
    await expect(on(page).planner()).toBeVisible();
    await on(page).planner.do.close();

    answer.open();

    await expect(on(page).plans.row(ALB.name)).not.toHaveAttribute('aria-busy');
    await expect(on(page).planner()).toBeHidden();
  });

  staticTest('can be tapped again when that failed', async ({ on, page }) => {
    const mend = await breakModule(page, 'planner');
    await page.goto('/');
    await on(page).plans.do.pick(ALB.name);
    await expect(on(page).main.locators.toasts).toHaveText(english['toast.unexpectedError']);
    await expect(on(page).plans.row(ALB.name)).not.toHaveAttribute('aria-busy');
    await mend();

    await on(page).plans.do.open(ALB.name);
  });
});

staticTest('the planner opens below a dialog opened meanwhile', async ({ on, page }) => {
  const letPlannerIn = await holdPlanner(page);
  await page.goto('/');
  await on(page).planner.locators.buttons.open.click();
  await on(page).main.do.openHelp();

  await letPlannerIn();

  await expect(on(page).planner()).toBeVisible();
  await expect(on(page).modal.help().locator(':focus')).toHaveCount(1);
  await page.goBack();
  await expect(on(page).modal.help()).toBeHidden();
  await expect(on(page).planner()).toBeVisible();
});
