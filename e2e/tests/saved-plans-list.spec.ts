import { expect, json, mockPlan, staticTest } from '../fixtures/api-mocks';
import { FAILED } from '../fixtures/api-responses';
import { messagesIn, planRoute } from '../fixtures/planner-journeys';

const english = messagesIn('en');

// Longer than the Undo window.
const PAST_UNDO_MS = 10_000;

// Saved on 1 to 4 July.
const [ALB, HARZ, LAKE, ODENWALD] = ['Swabian Alb', 'Harz', 'Around the lake', 'Odenwald'].map(
  (name, index) =>
    mockPlan({
      id: `33333333-3333-4333-8333-33333333333${index}`,
      name,
      updatedAt: `2026-07-0${index + 1}T00:00:00.000Z`,
    }),
);

staticTest.describe('four saved plans', () => {
  staticTest.use({ mockAccount: { tours: [], plans: [ALB, HARZ, LAKE, ODENWALD] } });

  staticTest('are all listed, the last changed first', async ({ on, page }) => {
    await page.goto('/');

    await on(page).tabs.do.showPlanned();

    await expect(on(page).plans.locators.rows).toContainText([
      ODENWALD.name,
      LAKE.name,
      HARZ.name,
      ALB.name,
    ]);
    await expect(on(page).tabs.locators.planCount).toHaveText('4');
  });

  staticTest('are no rides: the tour list and its count stay empty', async ({ on, page }) => {
    await page.goto('/');

    await expect(on(page).plans.locators.rows).toHaveCount(4);
    await expect(on(page).list.locators.count).toHaveText('0');
    await expect(on(page).list.locators.empty).toBeVisible();
    await expect(on(page).list.locators.rows).toHaveCount(0);
  });

  staticTest('are gone for the next person at this browser', async ({ on, page }) => {
    await page.goto('/');
    await on(page).tabs.do.showPlanned();

    await on(page).main.do.logout();

    await expect(on(page).main.locators.buttons.login).toBeVisible();
    await expect(on(page).plans()).toBeHidden();
    await expect(on(page).plans.locators.rows).toHaveCount(0);
  });
});

staticTest.describe('plans that do not load', () => {
  staticTest.use({
    mockAccount: { tours: [], plans: [ALB] },
    allowedConsoleErrors: { matching: [/status of 500 .*\/api\/v1\/plans/] },
  });

  staticTest('say so and load on another try', async ({ on, page }) => {
    let failing = true;
    await page.route('**/api/v1/plans', (route) =>
      failing ? json(route, { status: 500, body: FAILED }) : route.fallback(),
    );
    const { rows, loadError } = on(page).plans.locators;
    const { planned, failedMark, planCount } = on(page).tabs.locators;
    await page.goto('/');
    // Seen, and heard as part of the tab's name, from the done tab too.
    await expect(failedMark).toBeVisible();
    await expect(planned).toHaveAccessibleName(
      `${english['sidebar.tabPlanned']} ${english['plans.loadError']}`,
    );
    await expect(planCount).toBeHidden();
    await on(page).tabs.do.showPlanned();
    await expect(loadError).toContainText(english['plans.loadError']);
    await expect(rows).toHaveCount(0);
    failing = false;

    await on(page).plans.do.retryLoad();

    await expect(rows).toContainText([ALB.name]);
    await expect(loadError).toBeHidden();
    await expect(failedMark).toBeHidden();
    await expect(planCount).toHaveText('1');
  });

  staticTest('one by one leave the planner closed', async ({ on, page }) => {
    await page.route(`**/api/v1/plans/${ALB.id}`, (route) =>
      json(route, { status: 500, body: FAILED }),
    );
    await page.goto('/');

    await on(page).plans.do.pick(ALB.name);

    await expect(on(page).main.locators.alerts).toHaveText(english['toast.planOpenError']);
    await expect(on(page).planner()).toBeHidden();
    await expect(on(page).plans.row(ALB.name)).toBeEnabled();
  });
});

staticTest.describe('deleting a plan', () => {
  staticTest.use({ mockAccount: { tours: [], plans: [ALB, HARZ] } });

  staticTest('can be undone for a while', async ({ on, page, planApi }) => {
    await page.clock.install();
    const { rows } = on(page).plans.locators;
    await page.goto('/');
    await on(page).plans.do.open(ALB.name);

    await on(page).planner.do.deletePlan();
    await expect(on(page).planner()).toBeHidden();
    await expect(rows).toContainText([HARZ.name]);
    await expect(rows).toHaveCount(1);
    await expect(on(page).plans()).toBeVisible();
    await on(page).main.do.undo();
    await page.clock.runFor(PAST_UNDO_MS);
    await expect(rows).toContainText([HARZ.name, ALB.name]);
    expect(planApi.stored()).toEqual([ALB, HARZ]);

    await on(page).plans.do.open(ALB.name);
    await on(page).planner.do.deletePlan();
    await expect(rows).toHaveCount(1);
    await page.clock.runFor(PAST_UNDO_MS);
    await expect.poll(() => planApi.stored()).toEqual([HARZ]);
    await expect(rows).toContainText([HARZ.name]);
  });

  staticTest('asks first only where changes would be lost', async ({ on, page }) => {
    const { confirm } = on(page).modal;
    const { rows } = on(page).plans.locators;
    await page.goto('/');
    await on(page).plans.do.open(ALB.name);
    await on(page).planner.do.setName('Alb by night');

    await on(page).planner.do.deletePlan();
    await expect(confirm.locators.message).toHaveText(
      english['planner.discardMessage'].replace('{name}', 'Alb by night'),
    );
    await confirm.do.dismiss();
    await expect(confirm()).toBeHidden();
    await expect(on(page).planner.locators.save.name).toHaveValue('Alb by night');

    await on(page).planner.do.deletePlan();
    await confirm.do.confirm();
    await expect(on(page).planner()).toBeHidden();
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText([HARZ.name]);

    await on(page).main.do.undo();
    await expect(rows).toContainText([HARZ.name, ALB.name]);
  });

  staticTest.describe('while the API fails', () => {
    staticTest.use({ allowedConsoleErrors: { matching: [/status of 500 .*\/api\/v1\/plans\//] } });

    staticTest('brings it back and says so', async ({ on, page }) => {
      await page.clock.install();
      await page.route(`**/api/v1/plans/${ALB.id}`, (route) =>
        route.request().method() === 'DELETE'
          ? json(route, { status: 500, body: FAILED })
          : route.fallback(),
      );
      await page.goto('/');
      await on(page).plans.do.open(ALB.name);

      await on(page).planner.do.deletePlan();
      await expect(on(page).plans.locators.rows).toHaveCount(1);
      await page.clock.runFor(PAST_UNDO_MS);

      await expect(on(page).main.locators.alerts).toHaveText(english['toast.plansDeleteError.one']);
      await expect(on(page).plans.locators.rows).toContainText([HARZ.name, ALB.name]);
    });
  });
});

staticTest.describe('a full list', () => {
  const PLANS = Array.from({ length: 100 }, (_, index) =>
    mockPlan({
      id: `33333333-3333-4333-8333-${String(index).padStart(12, '0')}`,
      name: `Ride ${index}`,
      updatedAt: new Date(Date.UTC(2026, 0, 1 + index)).toISOString(),
    }),
  );
  staticTest.use({
    mockAccount: { tours: [], plans: PLANS },
    allowedConsoleErrors: { matching: [/status of 400 .*\/api\/v1\/plans/] },
  });

  staticTest(
    'makes room for a new plan without losing the draft',
    async ({ on, page, planApi }) => {
      await page.route('**/api/v1/plans', (route) =>
        route.request().method() === 'POST' && planApi.stored().length >= PLANS.length
          ? json(route, { status: 400, body: { error: 'errors.planLimit' } })
          : route.fallback(),
      );
      const { locators } = on(page).planner;
      const { rows } = on(page).plans.locators;
      await planRoute(page, on);
      await on(page).planner.do.setName('Harz');
      await on(page).planner.do.save();
      await expect(locators.save.error).toHaveText(english['errors.planLimit']);
      await on(page).planner.do.close();
      await expect(on(page).plans()).toBeVisible();
      await on(page).a11y.check('full list of plans');

      await on(page).list.do.enterSelectMode();
      await rows.nth(1).click();
      await on(page).list.do.deleteSelected();

      await expect(rows).toHaveCount(99);
      await expect(rows.nth(1)).toContainText('Ride 97');
      await expect(rows.nth(1)).toBeFocused();
      await on(page).planner.do.open();
      await expect(locators.stops).toHaveCount(2);
      // Within the Undo window: the plan just deleted goes first.
      await on(page).planner.do.save();
      await expect(locators.save.status).toHaveText(english['toast.planSaved']);
      expect(planApi.stored()).toHaveLength(100);
      expect(planApi.stored().map(({ name }) => name)).not.toContain('Ride 98');
      expect(planApi.stored().at(-1)?.name).toBe('Harz');
    },
  );

  staticTest(
    'saves the draft of a plan just deleted as a new one',
    async ({ on, page, planApi }) => {
      await page.clock.install();
      const { locators } = on(page).planner;
      await page.goto('/');
      await on(page).plans.do.open('Ride 99');
      await on(page).planner.do.setName('Ride 99, longer');
      await on(page).planner.do.close();

      await on(page).list.do.enterSelectMode();
      await on(page).plans.row('Ride 99').click();
      await on(page).list.do.deleteSelected();
      await on(page).planner.do.open();
      await expect(locators.offered.delete).not.toBeAttached();
      await on(page).planner.do.save();
      await expect(locators.save.status).toHaveText(english['toast.planSaved']);
      await page.clock.runFor(PAST_UNDO_MS);

      const names = planApi.stored().map(({ name }) => name);
      expect(names).toHaveLength(100);
      expect(names).toContain('Ride 99, longer');
      expect(names).not.toContain('Ride 99');
    },
  );
});
