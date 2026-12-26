import type { Page } from '@playwright/test';
import { expect, mockCollection, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import { gate, messagesIn, planRouteFromHere, type On } from '../fixtures/planner-journeys';

// What a tap opens can take seconds to load on a phone's network: the rider has moved on.

const english = messagesIn('en');
const RHINE = mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Rhine' });
const ALB = mockPlan({ id: '33333333-3333-4333-8333-333333333333', name: 'Swabian Alb' });
const BEST = mockCollection({
  id: '77777777-7777-4777-8777-777777777777',
  name: 'Best rides',
  tourIds: [RHINE.id],
});

// There a saved plan opens in the planner, without its card between.
const PHONE = { width: 390, height: 844 };

staticTest.use({ mockAccount: { tours: [RHINE], plans: [ALB], collections: [BEST] } });

/** Holds back the module of a screen; answers what lets it through and waits until it has run. */
async function holdModule(page: Page, name: string) {
  const held = gate();
  await page.route(`**/ui/${name}.js`, async (route) => {
    await held.opened;
    await route.fallback();
  });
  return async () => {
    held.open();
    await page.evaluate((url) => import(url), `/ui/${name}.js`);
  };
}

async function openPage(page: Page, on: On, address = '/') {
  await page.goto(address);
  await expect(on(page).list.row(RHINE.name)()).toBeVisible();
}

staticTest.describe('the planner stays closed', () => {
  staticTest('behind a dialog opened meanwhile', async ({ on, page }) => {
    const release = await holdModule(page, 'planner');
    await openPage(page, on);
    await on(page).places.do.start('planRoute');
    await on(page).main.do.openHelp();

    await release();

    await expect(on(page).planner()).toBeHidden();
    await page.goBack();
    await expect(on(page).modal.help()).toBeHidden();
    await expect(on(page).main.locators.buttons.help).toBeFocused();
  });

  staticTest('behind a tour opened meanwhile', async ({ on, page }) => {
    const release = await holdModule(page, 'planner');
    await openPage(page, on);
    await on(page).places.do.start('planRoute');
    await on(page).list.row(RHINE.name).do.tap();

    await release();

    await expect(on(page).planner()).toBeHidden();
    await expect(on(page).detail.locators.name).toBeFocused();
  });

  staticTest('for a collection tapped meanwhile that loads longer', async ({ on, page }) => {
    const releasePlanner = await holdModule(page, 'planner');
    const releaseCollection = await holdModule(page, 'collectionPanel');
    await openPage(page, on);
    await on(page).places.do.start('planRoute');
    await on(page).collections.do.open(BEST.name);

    await releasePlanner();
    await releaseCollection();

    await expect(on(page).collection()).toBeVisible();
    await expect(on(page).planner()).toBeHidden();
  });

  staticTest('when a saved plan was left for the other tab', async ({ on, page }) => {
    await page.setViewportSize(PHONE);
    const release = await holdModule(page, 'planner');
    await openPage(page, on);
    await on(page).plans.do.pick(ALB.name);
    await on(page).tabs.do.showDone();

    await release();

    await expect(on(page).plans.row(ALB.name)).not.toHaveAttribute('aria-busy');
    await expect(on(page).planner()).toBeHidden();
  });
});

staticTest.describe('the planner tapped last opens', () => {
  staticTest('and not the collection tapped before it', async ({ on, page }) => {
    const releasePlanner = await holdModule(page, 'planner');
    const releaseCollection = await holdModule(page, 'collectionPanel');
    await openPage(page, on);
    await on(page).collections.do.open(BEST.name);
    await on(page).places.do.start('planRoute');

    await releaseCollection();
    await releasePlanner();

    await expect(on(page).planner()).toBeVisible();
    await expect(page).not.toHaveURL(/collection\//);
  });

  staticTest('and not the tour in the address', async ({ on, page }) => {
    const release = await holdModule(page, 'planner');
    const answer = gate();
    await page.route('**/api/v1/tours', async (route) => {
      await answer.opened;
      await route.fallback();
    });
    await page.goto(`/#/tour/${RHINE.id}`);
    await on(page).places.do.start('planRoute');
    answer.open();
    await expect(on(page).list.row(RHINE.name)()).toBeVisible();

    await release();

    await expect(on(page).planner()).toBeVisible();
    await expect(page).not.toHaveURL(/tour/);
  });
});

staticTest('of two dialogs only the one tapped last opens', async ({ on, page }) => {
  const releaseProfile = await holdModule(page, 'profile');
  const releaseStats = await holdModule(page, 'statsModal');
  await openPage(page, on);
  await on(page).main.locators.buttons.profile.click();
  await on(page).main.locators.buttons.stats.click();

  await releaseProfile();
  await releaseStats();

  await expect(on(page).modal.stats()).toBeVisible();
  await expect(on(page).modal.profile()).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(on(page).main.locators.buttons.stats).toBeFocused();
});

staticTest('a kept plan comes back under a dialog opened meanwhile', async ({ on, page }) => {
  await page.goto('/');
  await planRouteFromHere(page, on);
  const release = await holdModule(page, 'planner');
  await page.reload();
  await on(page).main.do.openHelp();

  await release();

  await expect(on(page).planner.locators.stops).toHaveCount(2);
  expect(
    await on(page)
      .modal.help()
      .evaluate((help) => help.matches(':focus-within')),
  ).toBe(true);
  await page.goBack();
  await expect(on(page).modal.help()).toBeHidden();
  await expect(on(page).planner()).toBeVisible();
});

staticTest.describe('a planner that fails to load at first', () => {
  staticTest.use({
    allowedConsoleErrors: {
      matching: [/ERR_FAILED .*\/ui\/planner\.js/, /dynamically imported module/],
    },
  });

  staticTest('holds the kept plan behind its button', async ({ on, page }) => {
    const { locators } = on(page).planner;
    await page.goto('/');
    await planRouteFromHere(page, on);
    await page.route('**/ui/planner.js', (route) => route.abort(), { times: 1 });
    await page.reload();
    await expect(on(page).main.locators.toasts).toHaveText(english['toast.unexpectedError']);
    await expect(locators.offer).toHaveText(english['planner.resume']);

    await page.reload();

    await expect(locators.offer).toHaveText(english['planner.resume']);
    await on(page).planner.do.open();
    await expect(locators.stops).toHaveCount(2);
  });

  staticTest('leaves the saved plan to another tap', async ({ on, page }) => {
    // The app shows the failure itself; unhandled, it would end the test.
    await page.addInitScript(() =>
      window.addEventListener('unhandledrejection', (event) => event.preventDefault()),
    );
    const url = '**/ui/planner.js';
    await page.route(url, (route) => route.abort());
    await page.setViewportSize(PHONE);
    await openPage(page, on);

    await on(page).plans.do.pick(ALB.name);

    await expect(on(page).main.locators.toasts).toHaveText(english['toast.unexpectedError']);
    await expect(on(page).plans.row(ALB.name)).not.toHaveAttribute('aria-busy');
    await page.unroute(url);
    await on(page).plans.do.open(ALB.name);
  });
});
