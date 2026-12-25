import type { Page, Route } from '@playwright/test';
import { expect, json, mockPhoto, mockTour, staticTest } from '../fixtures/api-mocks';
import { fakeEntra } from '../fixtures/fake-entra';
import { gate, type On } from '../fixtures/planner-journeys';

// A session that ends under an open dialog leaves a signed-out page that works.

const ALPINE_LOOP = mockTour({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Alpine Loop',
  images: [1, 2].map((index) => mockPhoto({ id: `33333333-3333-4333-8333-00000000000${index}` })),
});

staticTest.use({
  allowedConsoleErrors: { matching: [/status of 401/] },
  mockAccount: { tours: [ALPINE_LOOP] },
});

const refuse = (route: Route) =>
  json(route, { status: 401, body: { error: 'errors.unauthorized' } });

async function expectSignedOut(page: Page, on: On) {
  await expect(on(page).main.locators.buttons.login).toBeVisible();
  await expect(on(page).main.locators.userMenu).toBeHidden();
}

staticTest.describe('on a phone', () => {
  // Too low for the signed-out page, which then has to scroll.
  staticTest.use({ viewport: { width: 390, height: 420 } });

  staticTest('the page scrolls again after a refused name change', async ({ on, page }) => {
    await page.goto('/');
    await on(page).main.do.openProfile();
    await page.route('**/api/v1/me', refuse);
    await on(page).modal.profile.do.setName('Someone');
    await on(page).modal.profile.do.saveName();
    await expectSignedOut(page, on);
    await expect(on(page).modal.profile()).toBeHidden();

    await on(page).main.do.scrollWithWheel(200);

    expect(await on(page).main.do.scrolledBy()).toBeGreaterThan(0);
  });
});

staticTest(
  'both of two stacked dialogs close, and open again after signing in',
  async ({ on, page }) => {
    await page.goto('/');
    await on(page).main.do.openProfile();
    await page.route('**/api/v1/account', refuse);
    await on(page).modal.profile.do.deleteAccount();
    await expectSignedOut(page, on);

    // The button is where the keyboard goes on from the closed dialogs.
    await page.keyboard.press('Tab');
    await expect(on(page).main.locators.buttons.promptLogin).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(on(page).main.locators.userMenu).toBeVisible();
    await on(page).main.do.openProfile();

    await expect(on(page).modal.profile()).toBeVisible();
    await expect(on(page).modal.profile.locators.deleteAccountModal.root).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(on(page).modal.profile()).toBeHidden();
  },
);

staticTest('closed dialogs leave no Back step behind', async ({ on, page }) => {
  await page.goto('/');
  await on(page).main.do.openProfile();
  await page.route('**/api/v1/account', refuse);
  await on(page).modal.profile.do.deleteAccount();
  await expectSignedOut(page, on);

  await page.goBack();

  await expect(page).toHaveURL('about:blank');
});

staticTest('the edit dialog opens again after signing in', async ({ on, page }) => {
  await page.goto('/');
  await on(page).list.row('Alpine Loop').do.click();
  await on(page).detail.do.openEdit();
  const refused = `**/api/v1/tours/${ALPINE_LOOP.id}`;
  await page.route(refused, refuse);
  await on(page).modal.edit.do.submit();
  await expectSignedOut(page, on);
  // The end of the session alone, without the name of a tour that is no longer on screen.
  await expect(on(page).main.locators.alerts).toHaveCount(1);
  await page.unroute(refused, refuse);

  await on(page).main.locators.buttons.login.click();
  await on(page).list.row('Alpine Loop').do.click();
  await on(page).detail.do.openEdit();

  await expect(on(page).modal.edit()).toBeVisible();
});

staticTest('help, open while the tours are refused, opens again', async ({ on, page }) => {
  const answer = gate();
  await page.route('**/api/v1/tours', async (route) => {
    await answer.opened;
    return refuse(route);
  });
  await page.goto('/');
  await on(page).main.do.openHelp();
  answer.open();
  await expectSignedOut(page, on);
  await expect(on(page).modal.help()).toBeHidden();

  await on(page).main.do.openHelp();

  await expect(on(page).modal.help()).toBeVisible();
});

staticTest('a photo and the question about it both close', async ({ on, page }) => {
  await page.route('**/api/v1/tours/*/images/*', refuse);
  await page.goto('/');
  await on(page).list.row('Alpine Loop').do.click();
  await on(page).detail.do.deletePhoto(0);
  await on(page).detail.do.openPhoto(0);
  await on(page).modal.lightbox.do.askToDelete();
  await expect(on(page).modal.confirm()).toBeVisible();

  // Sends the first photo's delete, which waits for Undo until then.
  await on(page).main.do.hidePage();

  await expectSignedOut(page, on);
  await expect(on(page).modal.confirm()).toBeHidden();
  await expect(on(page).modal.lightbox()).toBeHidden();
});

staticTest('the tour under the edit dialog opens again after signing in', async ({ on, page }) => {
  await fakeEntra(page);
  await page.route('**/api/v1/health', (route) => json(route, { body: { status: 'ok' } }));
  await page.goto('/');
  await on(page).main.locators.buttons.login.click();
  await on(page).list.row('Alpine Loop').do.click();
  await on(page).detail.do.openEdit();
  const refused = `**/api/v1/tours/${ALPINE_LOOP.id}`;
  await page.route(refused, refuse);
  await on(page).modal.edit.do.submit();
  await expectSignedOut(page, on);
  await page.unroute(refused, refuse);

  await on(page).main.locators.buttons.login.click();

  await expect(on(page).detail.locators.name).toHaveText('Alpine Loop');
  await expect(page).toHaveURL(/#\/tour\/11111111/);
});

staticTest(
  'a tour link outlives a dialog closed with Back while signed out',
  async ({ on, page }) => {
    await fakeEntra(page);
    await page.route('**/api/v1/health', (route) => json(route, { body: { status: 'ok' } }));
    await page.goto(`/#/tour/${ALPINE_LOOP.id}`);
    await on(page).main.do.openHelp();
    await page.goBack();
    await expect(on(page).modal.help()).toBeHidden();

    await on(page).main.locators.buttons.login.click();

    await expect(on(page).detail.locators.name).toHaveText('Alpine Loop');
  },
);
