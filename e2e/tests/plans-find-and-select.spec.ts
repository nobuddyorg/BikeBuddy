import { PLANNED_ROUTE, expect, json, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import { FAILED } from '../fixtures/api-responses';
import { messagesIn } from '../fixtures/planner-journeys';

// Search, sort and selection, which the planned tab shares with the done one.

const english = messagesIn('en');

const PAST_UNDO_MS = 10_000;

const plan = (index: number, { name, km }: { name: string; km: number }) =>
  mockPlan({
    id: `33333333-3333-4333-8333-33333333333${index}`,
    name,
    updatedAt: `2026-07-0${index}T00:00:00.000Z`,
    route: { ...PLANNED_ROUTE, distanceKm: km },
  });

const ALB = plan(1, { name: 'Swabian Alb', km: 90 });
const HARZ = plan(2, { name: 'Harz', km: 210 });
const TAUNUS = plan(3, { name: 'Taunus', km: 120 });
const TOURS = ['Taunus by night', 'Coastal Run'].map((name, index) =>
  mockTour({ id: `11111111-1111-4111-8111-11111111111${index}`, name }),
);

staticTest.use({ mockAccount: { tours: TOURS, plans: [ALB, HARZ, TAUNUS] } });

staticTest('selecting goes on in both lists with what a search has found', async ({ on, page }) => {
  const { planCount } = on(page).tabs.locators;
  const { names, hits } = on(page).search.locators;
  await page.goto('/');
  await on(page).tabs.do.showPlanned();

  await on(page).list.do.search('taunus');
  await expect(names).toHaveText(['Taunus by night', 'Taunus']);
  await expect(on(page).plans()).toBeHidden();
  await on(page).list.do.enterSelectMode();

  await expect(hits.first()).toBeHidden();
  await expect(on(page).plans.locators.names).toHaveText(['Taunus']);
  await expect(planCount).toHaveText('1 / 3');
  await expect(on(page).list.locators.count).toHaveText('1 / 2');
  // Its cross brings the tabs back, with the word searched for.
  await on(page).list.do.cancelSelect();
  await on(page).tabs.do.showDone();
  await expect(on(page).list.locators.names).toHaveText(['Taunus by night']);
  await expect(on(page).search.locators.field).toHaveValue('taunus');

  await on(page).list.do.search('coastal');
  await on(page).list.do.enterSelectMode();
  await expect(planCount).toHaveText('0 / 3');
  await expect(on(page).plans()).toContainText(english['tours.noMatch']);
  await on(page).a11y.check('no plan matches the search');
});

staticTest('sorting orders the plans too', async ({ on, page }) => {
  const { names } = on(page).plans.locators;
  await page.goto('/');
  await on(page).tabs.do.showPlanned();

  for (const { option, order } of [
    { option: 'date-desc', order: [TAUNUS, HARZ, ALB] },
    { option: 'date-asc', order: [ALB, HARZ, TAUNUS] },
    { option: 'name-asc', order: [HARZ, ALB, TAUNUS] },
    { option: 'length-desc', order: [HARZ, TAUNUS, ALB] },
  ]) {
    await on(page).list.do.sortBy(option);
    await expect(names).toHaveText(order.map(({ name }) => name));
  }
});

staticTest.describe('selected plans', () => {
  staticTest('are deleted together, and come back together', async ({ on, page, planApi }) => {
    await page.clock.install();
    const { names, rows } = on(page).plans.locators;
    const { selection, buttons } = on(page).list.locators;
    await page.goto('/');
    await on(page).tabs.do.showPlanned();
    await on(page).list.do.enterSelectMode();
    await expect(buttons.deleteSelected).toBeDisabled();
    await on(page).plans.row('Harz').click();
    await on(page).plans.row('Taunus').press(' ');
    await expect(on(page).plans.row('Taunus')).toBeFocused();
    await expect(on(page).plans.row('Taunus')).toHaveAttribute('aria-checked', 'true');
    await expect(selection.count).toHaveText('2 selected');
    await on(page).a11y.check('two plans selected');

    await on(page).list.do.deleteSeveral();
    await expect(names).toHaveText(['Swabian Alb']);
    await expect(selection.bar).toBeHidden();
    await expect(rows).toBeFocused();
    await expect(on(page).main.locators.toasts).toContainText('2 plans deleted.');
    await on(page).main.do.undo();
    await expect(names).toHaveText(['Taunus', 'Harz', 'Swabian Alb']);
    await page.clock.runFor(PAST_UNDO_MS);
    expect(planApi.stored()).toHaveLength(3);

    await on(page).list.do.enterSelectMode();
    await on(page).plans.row('Harz').click();
    await on(page).plans.row('Taunus').click();
    await on(page).list.do.deleteSeveral();
    await expect(names).toHaveText(['Swabian Alb']);
    await page.clock.runFor(PAST_UNDO_MS);
    await expect.poll(() => planApi.stored()).toEqual([ALB]);
  });

  staticTest('stay when the question is answered with no', async ({ on, page }) => {
    const { confirm } = on(page).modal;
    await page.goto('/');
    await on(page).tabs.do.showPlanned();
    await on(page).list.do.enterSelectMode();
    await on(page).plans.row('Harz').click();
    await on(page).plans.row('Taunus').click();

    await on(page).list.locators.buttons.deleteSelected.click();
    await expect(confirm()).toHaveAccessibleName('Delete 2 plans?');
    await confirm.do.dismiss();

    await expect(on(page).plans.locators.rows).toHaveCount(3);
    await expect(on(page).list.locators.selection.count).toHaveText('2 selected');
  });

  staticTest('leave the map as it is', async ({ on, page }) => {
    await page.goto('/');
    await on(page).list.row('Coastal Run').do.click();
    await expect(on(page).detail.locators.name).toHaveText('Coastal Run');
    await on(page).tabs.do.showPlanned();
    await on(page).list.do.enterSelectMode();
    await on(page).plans.row('Harz').click();

    await on(page).list.do.cancelSelect();

    await expect(on(page).plans.row('Harz')).toHaveRole('button');
    await expect(on(page).detail.locators.name).toHaveText('Coastal Run');
  });

  staticTest.describe('while the API fails', () => {
    staticTest.use({ allowedConsoleErrors: { matching: [/status of 500 .*\/api\/v1\/plans\//] } });

    staticTest('come back one by one', async ({ on, page, planApi }) => {
      await page.clock.install();
      await page.route(`**/api/v1/plans/${HARZ.id}`, (route) =>
        json(route, { status: 500, body: FAILED }),
      );
      await page.goto('/');
      await on(page).tabs.do.showPlanned();
      await on(page).list.do.enterSelectMode();
      await on(page).plans.row('Harz').click();
      await on(page).plans.row('Taunus').click();
      await on(page).list.do.deleteSeveral();
      await expect(on(page).plans.locators.rows).toHaveCount(1);
      await page.clock.runFor(PAST_UNDO_MS);

      await expect(on(page).main.locators.alerts).toHaveText(english['toast.plansDeleteError.one']);
      await expect(on(page).plans.locators.names).toHaveText(['Harz', 'Swabian Alb']);
      expect(planApi.stored()).toEqual([ALB, HARZ]);
    });
  });
});

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  staticTest('a hold selects a plan and a swipe deletes it', async ({ on, page }) => {
    await page.goto('/');
    await on(page).tabs.do.showPlanned();

    await on(page).plans.gestures('Harz').do.longPress();
    await expect(on(page).list.locators.selection.count).toHaveText('1 selected');
    await on(page).list.do.cancelSelect();
    await on(page).plans.gestures('Taunus').do.swipeToDelete();

    await expect(on(page).plans.locators.names).toHaveText(['Harz', 'Swabian Alb']);
    await expect(on(page).modal.confirm()).toBeHidden();
    await on(page).main.do.undo();
    await expect(on(page).plans.locators.names).toHaveText(['Taunus', 'Harz', 'Swabian Alb']);
  });
});
