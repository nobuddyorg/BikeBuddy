import type { Page } from '@playwright/test';
import { expect, json, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import { FAILED } from '../fixtures/api-responses';
import { gate, messagesIn, planRouteFromHere, type On } from '../fixtures/planner-journeys';
import { boxOf, takesEveryTap } from '../geometry';

// What search, selection and order of the sidebar's lists do beyond the happy path.

const english = messagesIn('en');

const PLANS = ['Harz', 'Taunus', 'Eifel', 'Spessart'].map((name, index) =>
  mockPlan({ id: `33333333-3333-4333-8333-33333333333${index}`, name }),
);
const tours = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    mockTour({
      id: `11111111-1111-4111-8111-${String(10 + index).padStart(12, '0')}`,
      name: `Ride ${10 + index}`,
      distance: 40 + index,
      createdAt: new Date(Date.UTC(2026, 0, 28 - index)).toISOString(),
    }),
  );

staticTest.use({ mockAccount: { tours: tours(11), plans: PLANS } });

staticTest.describe('a selection of plans', () => {
  staticTest.beforeEach(async ({ on, page }) => {
    await page.goto('/');
    await on(page).list.row('Ride 10').do.click();
    await expect(on(page).detail.locators.name).toHaveText('Ride 10');
    await on(page).tabs.do.showPlanned();
    await on(page).list.do.enterSelectMode();
    await on(page).plans.row('Harz').click();
  });

  staticTest('is ended with its cross, and leaves no row stuck', async ({ on, page }) => {
    await expect(on(page).tabs()).toBeHidden();
    await on(page).list.do.cancelSelect();
    await expect(on(page).tabs()).toBeVisible();
    await on(page).main.do.openStats();
    await on(page).modal.stats.locators.longest.button.click();
    await expect(on(page).detail.locators.name).toHaveText('Ride 20');

    await expect(on(page).list.locators.selection.bar).toBeHidden();
    await on(page).tabs.do.showPlanned();
    await expect(on(page).plans.row('Harz')).toHaveRole('button');
  });

  staticTest('stays when the open tour is deleted', async ({ on, page }) => {
    await on(page).detail.do.deleteTour();
    await expect(on(page).detail()).toBeHidden();

    await expect(on(page).list.locators.selection.bar).toContainText('1 selected');
    await expect(on(page).list.locators.selection.bar).toBeVisible();
    await expect(on(page).plans.row('Harz')).toHaveAttribute('aria-checked', 'true');
  });

  staticTest('survives a search, and the question names what goes', async ({ on, page }) => {
    const { message } = on(page).modal.confirm.locators;
    const { deleteSelected } = on(page).list.locators.buttons;
    await on(page).plans.row('Taunus').click();
    await on(page).list.do.search('harz');
    await expect(on(page).plans.locators.rows).toHaveCount(1);
    await deleteSelected.click();
    await expect(on(page).modal.confirm()).toHaveAccessibleName('Delete 2 plans?');
    await expect(message).toHaveText('• Harz\n• Taunus');
    await expect(message).not.toContainText('+');
    await on(page).modal.confirm.do.dismiss();

    await on(page).list.do.search('');
    await on(page).plans.row('Eifel').click();
    await on(page).plans.row('Spessart').click();
    await deleteSelected.click();

    await expect(message).toContainText('+ 1');
  });

  staticTest('ends with Back, which stays in the app', async ({ on, page }) => {
    const { buttons, selection } = on(page).list.locators;
    await expect(buttons.selectMode).toBeHidden();

    await page.goBack();

    await expect(selection.bar).toBeHidden();
    await expect(buttons.selectMode).toBeVisible();
    await expect(on(page).plans.row('Harz')).toHaveRole('button');
    await expect(on(page).detail.locators.name).toHaveText('Ride 10');
  });

  staticTest('leaves the focus on Select when it is cancelled', async ({ on, page }) => {
    await on(page).list.do.cancelSelect();

    await expect(on(page).list.locators.buttons.selectMode).toBeFocused();
  });

  staticTest('gives the focus back to a plan brought back', async ({ on, page }) => {
    await on(page).list.do.deleteSelected();
    await expect(on(page).plans.locators.rows).toHaveCount(3);

    await on(page).main.do.undo();

    await expect(on(page).plans.row('Harz')).toBeFocused();
  });
});

staticTest('counts are spoken, not only shown', async ({ on, page }) => {
  const { status } = on(page).list.locators;
  const found = on(page).search.locators.status;
  await page.goto('/');
  await expect(status).toHaveRole('status');

  await on(page).list.do.search('harz');
  await expect(found).toHaveText(english['search.found.one'].replace('{count}', '1'));
  await on(page).list.do.search('');
  await expect(found).toBeEmpty();
  await on(page).list.do.enterSelectMode();
  await on(page).list.row('Ride 12').do.click();

  await expect(status).toHaveText('1 selected');
  await on(page).list.do.cancelSelect();
  await expect(status).toBeEmpty();
});

staticTest.describe('while the plans cannot be loaded', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of 500 .*\/api\/v1\/plans/] } });

  staticTest('a search says so below what it has found', async ({ on, page }) => {
    await page.route('**/api/v1/plans', (route) => json(route, { status: 500, body: FAILED }));
    await page.goto('/');

    await on(page).list.do.search('ride 1');

    const { hits, nothing, status } = on(page).search.locators;
    await expect(hits).toHaveCount(10);
    await expect(on(page).search()).toContainText(english['plans.loadError']);
    await on(page).list.do.search('harz');
    await expect(status).toHaveText(english['plans.loadError']);
    await expect(nothing).toBeHidden();
  });
});

staticTest('a newly saved plan is not hidden by an older search', async ({ on, page }) => {
  await page.goto('/');
  await on(page).list.do.search('harz');
  await expect(on(page).search.locators.names).toHaveText(['Harz']);
  await planRouteFromHere(page, on);

  await on(page).planner.do.save();
  await expect(on(page).planner.locators.save.status).toHaveText(english['toast.planSaved']);
  await on(page).planner.do.close();

  await expect(on(page).plans.locators.rows).toHaveCount(5);
  await expect(on(page).list.locators.search).toHaveValue('');
  expect(new URL(page.url()).search).toBe('');
});

staticTest('a search begun while a new plan is saved stays', async ({ on, page }) => {
  const answer = gate();
  await page.route('**/api/v1/plans', async (route) => {
    if (route.request().method() === 'POST') await answer.opened;
    return route.fallback();
  });
  await page.goto('/');
  await on(page).list.do.search('eifel');
  await expect(on(page).search.locators.names).toHaveText(['Eifel']);
  await planRouteFromHere(page, on);
  await on(page).planner.do.save();
  await page.goBack();
  await expect(on(page).planner()).toBeHidden();
  expect(new URL(page.url()).search).toBe('');
  await on(page).list.do.search('harz');
  await expect(on(page).search.locators.names).toHaveText(['Harz']);

  answer.open();

  await expect(on(page).tabs.locators.planCount).toHaveText('5');
  await expect(on(page).list.locators.search).toHaveValue('harz');
});

staticTest('the map filter counts only where its switch is', async ({ on, page }) => {
  const { count } = on(page).list.locators;
  await page.goto('/');
  // None of them has a track, so none is in view.
  await on(page).list.do.showOnlyToursInView();
  await expect(count).toHaveText('0 / 11');

  await on(page).tabs.do.showPlanned();
  await expect(count).toHaveText('11');
  await on(page).tabs.do.showDone();

  await expect(count).toHaveText('0 / 11');
});

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: { width: 390, height: 600 }, hasTouch: true, isMobile: true });

  staticTest('the selection bar stays in reach at the end of a list', async ({ on, page }) => {
    const { buttons, rows, selection } = on(page).list.locators;
    await page.goto('/');
    await on(page).list.do.enterSelectMode();
    await expect(buttons.deleteSelected).toHaveCSS('opacity', '0.4');
    await on(page).list.row('Ride 10').do.click();
    await expect(buttons.deleteSelected).toHaveCSS('opacity', '1');

    await rows.last().scrollIntoViewIfNeeded();

    await expect(rows.first()).not.toBeInViewport();
    await expect(selection.bar).toBeInViewport({ ratio: 1 });
    await on(page).a11y.check('selecting tours on a phone');
  });

  staticTest('the sort menu closes behind the focus', async ({ on, page }) => {
    const { sortMenu } = on(page).list.locators.buttons;
    await page.goto('/');
    await sortMenu.click();
    await expect(sortMenu).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Shift+Tab');
    await expect(sortMenu).toHaveAttribute('aria-expanded', 'false');

    await sortMenu.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');

    await expect(sortMenu).toHaveAttribute('aria-expanded', 'false');
    await expect(sortMenu).toBeFocused();
  });
});

staticTest.describe('on a phone held sideways', () => {
  staticTest.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  staticTest('the list keeps its height and scrolls with its controls', async ({ on, page }) => {
    const { container, rows } = on(page).list.locators;
    await page.goto('/');
    await expect(rows).toHaveCount(11);

    const list = await boxOf(container);
    const row = await boxOf(rows.first());

    expect(list.height).toBeGreaterThanOrEqual(row.height * 11);
    await rows.last().scrollIntoViewIfNeeded();
    await expect(rows.last()).toBeInViewport({ ratio: 1 });
  });

  staticTest('every order can be picked and a focused row stays clear', async ({ on, page }) => {
    const { buttons, rows, selection } = on(page).list.locators;
    await page.goto('/');
    await on(page).list.do.enterSelectMode();
    await on(page).list.row('Ride 19').locators.content.focus();
    for (let step = 0; step < 8; step++) {
      await page.keyboard.press('Shift+Tab');
      const bar = await boxOf(selection.bar);
      const row = await boxOf(rows.locator(':focus'));
      expect(row.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    }

    await on(page).list.do.cancelSelect();
    await page.setViewportSize({ width: 667, height: 375 });
    await buttons.sortMenu.click();
    await buttons.sortOptions.last().click();

    await expect(page).toHaveURL(/sort=length-asc/);
  });
});

staticTest.describe('three hundred rides', () => {
  staticTest.use({ mockAccount: { tours: tours(300) } });

  // A day without a ride a year ago, whose line would come late and push the list down.
  staticTest.beforeEach(async ({ page }) => page.clock.setFixedTime('2027-03-01T10:00:00Z'));

  for (const { layout, viewport } of [
    { layout: 'the list of a desktop', viewport: { width: 1280, height: 700 } },
    { layout: 'the page of a phone', viewport: { width: 390, height: 664 } },
  ]) {
    staticTest(`are one list down to the last, in ${layout}`, async ({ on, page }) => {
      const { count, rows } = on(page).list.locators;
      await page.setViewportSize(viewport);
      await page.goto('/');
      await expect(rows).toHaveCount(300);
      await expect(count).toHaveText('300');

      await rows.last().scrollIntoViewIfNeeded();

      await expect(rows.last()).toContainText('Ride 309');
      expect(await takesEveryTap(rows.last())).toBe(true);
    });
  }

  staticTest.describe('with long names, on a phone', () => {
    const ending = 'over the high passes and home along the lake in the evening';
    staticTest.use({
      viewport: { width: 390, height: 844 },
      mockAccount: {
        tours: tours(300).map((tour) => ({ ...tour, name: `${tour.name} ${ending}` })),
      },
    });

    /** Row after row, as a finger does: only what was in view has its height. Returns where one is then. */
    async function scrollDeep(page: Page, on: On) {
      const { rows } = on(page).list.locators;
      const row = on(page).list.row(`Ride 113 ${ending}`);
      for (let index = 0; index <= 105; index += 5) await rows.nth(index).scrollIntoViewIfNeeded();
      const top = async () => (await boxOf(row())).y;
      return { row, top, before: await top() };
    }

    staticTest('stay in their place while some are selected', async ({ on, page }) => {
      const { selection } = on(page).list.locators;
      await page.goto('/');
      await on(page).list.do.enterSelectMode();
      const { before, row, top } = await scrollDeep(page, on);

      await row.do.click();
      await expect(selection.count).toHaveText('1 selected');
      expect(await top()).toBe(before);

      // Not by its cross: Playwright scrolls to what sticks to the top before it clicks.
      await page.goBack();
      await expect(selection.bar).toBeHidden();
      await expect.poll(top).toBe(before);
    });

    staticTest('stay in their place while one is open', async ({ on, page }) => {
      await page.goto('/');
      const { before, row, top } = await scrollDeep(page, on);

      await row.do.click();
      await expect(on(page).detail()).toBeVisible();
      await page.goBack();

      await expect(on(page).detail()).toBeHidden();
      await expect.poll(top).toBe(before);
    });
  });
});
