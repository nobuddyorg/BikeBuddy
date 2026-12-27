import type { Page } from '@playwright/test';
import { expect } from '../fixtures/api-mocks';
import { english } from '../fixtures/collection-journeys';
import { fakeEntra, type FakeEntra } from '../fixtures/fake-entra';
import type { On } from '../fixtures/planner-journeys';
import { RIDE_THAT_FITS } from '../fixtures/road-rides';
import { roadTest } from '../fixtures/road-test';
import { dayOf, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { WEEKEND } from '../fixtures/trips';

// The start of the page while nobody can say who is there: with the real MSAL against a stand-in tenant.
// The copy on the device proves nobody, and what the browser remembers of the session stays as it was.

const test = roadTest.extend<{ entra: FakeEntra }>({
  entra: [async ({ page }, use) => use(await fakeEntra(page)), { auto: true }],
});

test.use({
  mockAccount: { tours: [RIDE_THAT_FITS], trips: [WEEKEND] },
  allowedConsoleErrors: { matching: [/net::ERR_/, /Failed to fetch/, /status of 400/] },
});

const AS_OF = 'Offline. As of 08:00.';

async function signIn(page: Page, on: On) {
  await on(page).main.locators.buttons.login.click();
  // Settled: the page has gone to the tenant and come back.
  await expect(on(page).list.row(RIDE_THAT_FITS.name)()).toBeVisible();
}

const remembered = (page: Page) =>
  page.evaluate(() => [
    localStorage.getItem('bb-signed-in'),
    sessionStorage.getItem('bb-silent-sign-in'),
    Object.keys(localStorage).filter((key) => key.includes('refreshtoken')).length,
  ]);

/** Drops what this browser remembers under these keys, once no page of the app writes there any more. */
async function forget(page: Page, keys: RegExp) {
  await page.goto('/privacy.html');
  await page.evaluate((pattern) => {
    for (const key of Object.keys(localStorage)) {
      if (pattern.test(key)) localStorage.removeItem(key);
    }
  }, keys);
}

/** Notes each frame in which the page asks a rider to sign in; answers whether there was one. */
async function watchForSignIn(page: Page) {
  await page.addInitScript(`
    const look = () => {
      const button = document.getElementById('btn-login-sidebar');
      window.askedToSignIn ||= button?.checkVisibility({ visibilityProperty: true }) ?? false;
      requestAnimationFrame(look);
    };
    // Before that nothing is painted: its styles are still to come.
    document.addEventListener('DOMContentLoaded', look);
  `);
  return () => page.evaluate<boolean>('window.askedToSignIn');
}

/** As after an hour in a pocket. */
const letAccessTokenExpire = (page: Page) => forget(page, /\|accesstoken\|/);

test.beforeEach(async ({ on, page }) => {
  await page.goto('/');
  await signIn(page, on);
});

for (const [how, lose, starts] of [
  // Twice, as it was the second start that lost the session.
  ['is gone', 'cut', 2],
  ['answers nothing', 'hang', 1],
] as const) {
  test(`an expired token while the network ${how} shows the copy, and no question`, async ({
    collectionApi,
    entra,
    network,
    on,
    page,
  }) => {
    const { device, main, trip } = on(page);
    await openTrip(page, { on, trip: WEEKEND });
    await device.do.keepOpenTrip();
    await letAccessTokenExpire(page);
    const before = await remembered(page);
    const visits = entra.authorizeVisits.length;
    const wasAsked = await watchForSignIn(page);

    await network[lose]();
    for (let start = 0; start < starts; start += 1) {
      await device.do.startApp();
      await expect(device()).toHaveText(AS_OF);
      await expect(main.locators.userMenu).toBeVisible();
      await expect(main.locators.toasts).toHaveCount(0);
      // Nor while the page still waited for an answer.
      expect(await wasAsked()).toBe(false);
      expect(await remembered(page)).toEqual(before);
    }
    await on(page).today.do.showPlan();
    await on(page).tripDay(1).do.choose('optional');
    await expect(trip.locators.saveStatus).toContainText('waiting for a network');

    await network.restore();
    await main.do.showPage();
    await expect
      .poll(() => dayOf(storedTrip(collectionApi, WEEKEND), 1).optional === true)
      .toBe(true);
    await expect(device()).toContainText('Ready offline');
    expect(entra.authorizeVisits).toHaveLength(visits);
  });
}

test('a session that is over asks to sign in once the network is back, and then saves', async ({
  collectionApi,
  entra,
  network,
  on,
  page,
}) => {
  const { device, main } = on(page);
  await openTrip(page, { on, trip: WEEKEND });
  await device.do.keepOpenTrip();
  await letAccessTokenExpire(page);
  entra.refreshTokens = 'expired';
  entra.session = 'ended';
  await network.cut();
  await device.do.startApp();
  await on(page).today.do.showPlan();
  await on(page).tripDay(1).do.choose('optional');

  await network.restore();
  const question = main.locators.alerts.filter({ hasText: english['offline.signIn'] });
  await expect(question).toBeVisible();
  // The copy stays, and the page is not left for the tenant by itself.
  await expect(device()).toContainText(AS_OF);
  await expect(on(page).tripDay(1)()).toContainText('Optional');
  expect(dayOf(storedTrip(collectionApi, WEEKEND), 1).optional).toBeUndefined();

  entra.session = 'alive';
  await question.getByRole('button', { name: 'Sign In' }).click();
  await expect
    .poll(() => dayOf(storedTrip(collectionApi, WEEKEND), 1).optional === true)
    .toBe(true);
});

test('without a trip on the device it says so, and goes on by itself', async ({
  network,
  on,
  page,
}) => {
  const { device, main } = on(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
  await page.evaluate(`import('/ui/offlineStore.js').then(({ offlineStore }) =>
    offlineStore.trips.remove('${WEEKEND.id}'))`);
  await letAccessTokenExpire(page);
  const before = await remembered(page);
  await network.cut();
  await device.do.startApp();
  await expect(main.locators.alerts).toHaveText(english['offline.noTrip']);
  await expect(main.locators.buttons.login).toBeVisible();
  expect(await remembered(page)).toEqual(before);
  await main.locators.buttons.login.click();
  await expect(main.locators.alerts.last()).toHaveText(english['errors.network']);

  await network.restore();
  await expect(main.locators.userMenu).toBeVisible();
  await expect(main.locators.alerts.filter({ hasText: english['offline.noTrip'] })).toHaveCount(0);
});

test('a browser that has forgotten the account still opens the trip', async ({
  entra,
  network,
  on,
  page,
}) => {
  const { device, main } = on(page);
  await openTrip(page, { on, trip: WEEKEND });
  await device.do.keepOpenTrip();
  await forget(page, /^(?!bb-signed-in$)/);
  await network.cut();
  await device.do.startApp();
  await expect(device()).toHaveText(AS_OF);
  expect(entra.authorizeVisits).toHaveLength(1);
  await network.restore();
  await expect(main.locators.alerts).toContainText(english['offline.signIn']);
});

test('after a sign-out the device has nothing, before the tenant is asked', async ({
  entra,
  network,
  on,
  page,
}) => {
  const { device, main } = on(page);
  await openTrip(page, { on, trip: WEEKEND });
  await device.do.keepOpenTrip();
  await main.do.logout();
  await expect.poll(() => entra.logoutVisits).toBe(1);
  await expect(main.locators.buttons.login).toBeVisible();
  // The page may still be on its way back from the tenant.
  await expect(async () => {
    expect(await device.kept()).toMatchObject({ riderId: '', trips: 0 });
  }).toPass();
  await network.cut();
  await device.do.startApp();
  await expect(main.locators.buttons.login).toBeVisible();
  await expect(on(page).trip()).toBeHidden();
});

test('another rider who signs in finds nothing of the first', async ({
  collectionApi,
  entra,
  on,
  page,
}) => {
  const { device } = on(page);
  await openTrip(page, { on, trip: WEEKEND });
  await device.do.keepOpenTrip();
  const { riderId } = await device.kept();
  // The browser has lost the session of the first, who never signed out.
  await forget(page, /./);
  // Now that nothing of the first asks for it any more.
  collectionApi.remove(WEEKEND.id);
  entra.userId = '44444444-4444-4444-8444-444444444444';
  await device.do.startApp();
  await signIn(page, on);
  const kept = await device.kept();
  expect(kept.trips).toBe(0);
  expect(kept.riderId).not.toBe(riderId);
});

test('a copy on the screen goes once another tab has signed out', async ({ network, on, page }) => {
  const { device, main } = on(page);
  await openTrip(page, { on, trip: WEEKEND });
  await device.do.keepOpenTrip();
  await network.cut();
  await device.do.startApp();
  await expect(device()).toHaveText(AS_OF);
  // What a sign-out leaves behind in the storage that both tabs share.
  await page.evaluate(`(async () => {
    localStorage.clear();
    const { forgetDevice } = await import('/ui/offlineStore.js');
    await forgetDevice();
  })()`);
  await network.restore();
  await expect(main.locators.buttons.login).toBeVisible();
  await expect(on(page).trip()).toBeHidden();
});
