import type { Page, Route } from '@playwright/test';
import { expect, json, mockTour, staticTest } from '../fixtures/api-mocks';
import { accessTokenOf, fakeEntra } from '../fixtures/fake-entra';
import { gate } from '../fixtures/planner-journeys';

// The session ends while a delete still waits out its Undo window: signing out sends the delete,
// and nothing of the rider comes back on the signed-out page.

const ALPS = mockTour({
  id: '12121212-1212-4121-8121-121212121212',
  name: 'Alps crossing',
  heatmapData: [
    [46.5, 9.8],
    [46.6, 9.9],
  ],
});
const LAKE = mockTour({
  id: '34343434-3434-4343-8343-343434343434',
  name: 'Lake loop',
  heatmapData: [
    [47.6, 9.3],
    [47.7, 9.4],
  ],
});

type On = Parameters<Parameters<typeof staticTest>[2]>[0]['on'];

const refuse = (route: Route) =>
  json(route, { status: 401, body: { error: 'errors.unauthorized' } });

async function deleteAlps({ on, page }: { on: On; page: Page }) {
  await on(page).list.row('Alps crossing').do.click();
  await on(page).detail.do.deleteTour();
  await expect(on(page).list.row('Alps crossing')()).toHaveCount(0);
  await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
}

async function pressUndo({ on, page }: { on: On; page: Page }) {
  const undo = on(page).main.locators.toastActions.and(page.getByRole('button', { name: 'Undo' }));
  await undo.click();
  await expect(undo).toHaveCount(0);
}

async function expectNothingOfTheRider({ on, page }: { on: On; page: Page }) {
  await expect(on(page).main.locators.buttons.login).toBeVisible();
  await expect(on(page).map()).toHaveAttribute('data-route-lines', '0');
  await expect(on(page).list.row('Alps crossing')()).toHaveCount(0);
}

staticTest.use({ mockAccount: { tours: [ALPS, LAKE] } });

staticTest(
  'signing out sends a pending delete, and Undo then draws nothing',
  async ({ on, page }) => {
    await page.clock.install();
    await page.goto('/');
    const deleted: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'DELETE') deleted.push(new URL(request.url()).pathname);
    });
    await deleteAlps({ on, page });

    // The clock stands still: only signing out can send it.
    await on(page).main.do.logout();
    await expectNothingOfTheRider({ on, page });
    await pressUndo({ on, page });

    await expectNothingOfTheRider({ on, page });
    await expect(on(page).main.locators.alerts).toContainText('Too late to undo');
    expect(deleted).toEqual([`/api/v1/tours/${ALPS.id}`]);
  },
);

staticTest('signing out at Entra sends a pending delete as the rider', async ({ on, page }) => {
  const entra = await fakeEntra(page);
  await page.route('**/api/v1/health', (route) => json(route, { body: { status: 'ok' } }));
  await page.goto('/');
  await on(page).main.locators.buttons.login.click();
  const sent: { authorization?: string; logoutVisits: number }[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'DELETE') return;
    const { authorization } = request.headers();
    sent.push({ authorization, logoutVisits: entra.logoutVisits });
  });
  await deleteAlps({ on, page });

  await on(page).main.do.logout();

  await expect.poll(() => entra.logoutVisits).toBe(1);
  await expect(on(page).main.locators.buttons.login).toBeVisible();
  expect(sent).toEqual([
    { authorization: `Bearer ${accessTokenOf(entra.userId)}`, logoutVisits: 0 },
  ]);
});

staticTest(
  'signing out waits for a delete already on its way, and only once',
  async ({ on, page }) => {
    const answer = gate();
    const entra = await fakeEntra(page);
    await page.route('**/api/v1/health', (route) => json(route, { body: { status: 'ok' } }));
    await page.route(`**/api/v1/tours/${ALPS.id}`, async (route) => {
      if (route.request().method() === 'DELETE') await answer.opened;
      return route.fallback();
    });
    await page.goto('/');
    await on(page).main.locators.buttons.login.click();
    await deleteAlps({ on, page });
    const sent = page.waitForRequest((request) => request.method() === 'DELETE');
    await on(page).main.do.hidePage();
    await sent;

    await on(page).main.do.logout();

    await expect(on(page).modal.profile.locators.buttons.logout).toBeDisabled();
    expect(entra.logoutVisits).toBe(0);
    answer.open();
    await expect.poll(() => entra.logoutVisits).toBe(1);
  },
);

staticTest('a tour deleted while signing out waits goes too', async ({ on, page }) => {
  const answer = gate();
  const deleted: string[] = [];
  await page.route('**/api/v1/tours/*', async (route) => {
    if (route.request().method() !== 'DELETE') return route.fallback();
    deleted.push(route.request().url().split('/').pop() ?? '');
    await answer.opened;
    return route.fallback();
  });
  await page.goto('/');
  await deleteAlps({ on, page });
  await on(page).main.do.logout();
  await page.keyboard.press('Escape');
  await on(page).list.row('Lake loop').do.click();
  await on(page).detail.do.deleteTour();
  await expect(on(page).list.row('Lake loop')()).toHaveCount(0);
  expect(deleted).toEqual([ALPS.id]);

  answer.open();

  await expect(on(page).main.locators.buttons.login).toBeVisible();
  expect(deleted).toEqual([ALPS.id, LAKE.id]);
});

// Back shows the page as it was left, from a cache that the headless browser does not have.
staticTest('nothing of the rider is left behind the logout page', async ({ on, page }) => {
  await fakeEntra(page);
  await page.route('**/api/v1/health', (route) => json(route, { body: { status: 'ok' } }));
  // The browser stays on the page, as it is kept for Back.
  await page.route('**/oauth2/v2.0/logout**', (route) => route.fulfill({ status: 204 }));
  await page.goto('/');
  await on(page).main.locators.buttons.login.click();
  await on(page).list.do.search('Alps');
  const asked = page.waitForRequest('**/oauth2/v2.0/logout**');

  await on(page).main.do.logout();
  await asked;

  await expectNothingOfTheRider({ on, page });
  await expect(on(page).modal.profile.locators.email).toBeHidden();
  await expect(on(page).list.locators.search).toHaveValue('');
  // Without it the sign-out still under way would refuse the next sign-in.
  const reloaded = page.waitForEvent('load');
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })),
  );
  await reloaded;
  await on(page).main.locators.buttons.login.click();
  await expect(on(page).main.locators.userMenu).toBeVisible();
});

staticTest('a deleted account leaves no delete to fail later', async ({ on, page }) => {
  await page.clock.install();
  await page.route('**/api/v1/account', (route) => route.fulfill({ status: 204 }));
  const deleted: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'DELETE') deleted.push(new URL(request.url()).pathname);
  });
  await page.goto('/');
  await deleteAlps({ on, page });
  await on(page).main.do.openProfile();
  await on(page).modal.profile.do.deleteAccount();
  await expectNothingOfTheRider({ on, page });

  await page.clock.runFor(7000);

  await expect(on(page).main.locators.alerts.filter({ hasText: 'Could not' })).toHaveCount(0);
  expect(deleted).toEqual(['/api/v1/account']);
});

staticTest.describe('the server hangs on the delete', () => {
  staticTest('signing out does not wait for it', async ({ on, page }) => {
    await page.clock.install();
    await page.route(`**/api/v1/tours/${ALPS.id}`, (route) =>
      route.request().method() === 'DELETE' ? undefined : route.fallback(),
    );
    await page.goto('/');
    await deleteAlps({ on, page });

    const deleteRequest = page.waitForRequest((request) => request.method() === 'DELETE');
    await on(page).main.do.logout();
    await deleteRequest;
    await page.clock.runFor(11_000);

    await expect(on(page).main.locators.userMenu).toBeHidden();
    await expectNothingOfTheRider({ on, page });
  });
});

staticTest.describe('the session expires within the Undo window', () => {
  staticTest.use({
    allowedConsoleErrors: { matching: [/status of 401/, /answered 401/] },
  });

  staticTest('Undo draws nothing, and the tour is there after signing in', async ({ on, page }) => {
    await page.clock.install();
    await page.goto('/');
    await deleteAlps({ on, page });
    await page.route(`**/api/v1/tours/${LAKE.id}`, refuse);
    await on(page).list.row('Lake loop').do.click();
    await expectNothingOfTheRider({ on, page });

    await pressUndo({ on, page });
    await expectNothingOfTheRider({ on, page });

    await on(page).main.locators.buttons.login.click();
    await expect(on(page).list.row('Alps crossing')()).toBeVisible();
  });

  staticTest('a refused delete draws nothing', async ({ on, page }) => {
    await page.clock.install();
    await page.goto('/');
    await deleteAlps({ on, page });
    await page.route(`**/api/v1/tours/${ALPS.id}`, refuse);

    await page.clock.runFor(7000);

    const failed = on(page).main.locators.alerts.filter({ hasText: 'delete' });
    await expect(failed).toBeVisible();
    await expectNothingOfTheRider({ on, page });
  });
});
