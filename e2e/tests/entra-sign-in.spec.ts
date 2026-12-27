import type { Page, Route } from '@playwright/test';
import { expect, json, mockApi, mockTour, staticTest } from '../fixtures/api-mocks';
import { accessTokenOf, fakeEntra, type FakeEntra } from '../fixtures/fake-entra';

// The real MSAL against a fake tenant: the redirect sign-in, this page doubling as the redirect
// bridge, and the renewals after Entra's 24-hour cap on a SPA's refresh token.
const test = staticTest.extend<{ entra: FakeEntra; healthChecks: string[] }>({
  entra: async ({ page }, use) => {
    await use(await fakeEntra(page));
  },
  healthChecks: [
    async ({ page }, use) => {
      const requested: string[] = [];
      await page.route('**/api/v1/health', (route) => {
        requested.push(route.request().url());
        return route.fulfill({ contentType: 'application/json', body: '{"status":"ok"}' });
      });
      await use(requested);
    },
    { auto: true },
  ],
});

test.use({
  // The browser logs the fake tenant's refusal of an expired refresh token (AADSTS700084).
  allowedConsoleErrors: { matching: [/status of 400 .*oauth2\/v2\.0\/token/] },
  mockAccount: {
    tours: [mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Alpine Loop' })],
  },
});

const topLevel = (entra: FakeEntra) => entra.authorizeVisits.filter((visit) => !visit.inIframe);
const silentInIframe = (entra: FakeEntra) =>
  entra.authorizeVisits.filter((visit) => visit.inIframe && visit.prompt === 'none');

type On = Parameters<Parameters<typeof test>[2]>[0]['on'];

async function signIn(page: Page, on: On) {
  await page.goto('/');
  await on(page).main.locators.buttons.login.click();
  // Settled: no token request of this load may meet the tenant state the test changes next.
  await expect(on(page).list.row('Alpine Loop')()).toBeVisible();
}

test('signs in on the address of a tour, and opens it', async ({ on, page, entra }) => {
  await page.goto('/#/tour/11111111-1111-4111-8111-111111111111');

  await on(page).main.locators.buttons.login.click();

  await expect(on(page).detail.locators.name).toHaveText('Alpine Loop');
  await expect(page).toHaveURL(/#\/tour\/11111111/);
  expect(topLevel(entra)).toHaveLength(1);
});

test('signs in through a redirect, without a popup, and wakes the API on load', async ({
  on,
  page,
  entra,
  healthChecks,
}) => {
  await page.goto('/');
  await expect(on(page).main.locators.buttons.login).toBeVisible();
  expect(healthChecks).toHaveLength(1);

  await on(page).main.locators.buttons.login.click();

  await expect(on(page).main.locators.userMenu).toBeVisible();
  await expect(on(page).list.row('Alpine Loop')()).toBeVisible();
  expect(entra.authorizeVisits).toEqual([{ prompt: null, inIframe: false }]);
  expect(page.context().pages()).toHaveLength(1);
});

test('renews an expired refresh token through the hidden iframe, without a click', async ({
  on,
  page,
  entra,
}) => {
  await signIn(page, on);
  entra.refreshTokens = 'expired';

  await page.reload();

  await expect(on(page).main.locators.userMenu).toBeVisible();
  await expect(on(page).list.row('Alpine Loop')()).toBeVisible();
  expect(silentInIframe(entra)).toHaveLength(1);
  expect(topLevel(entra)).toHaveLength(1);
});

test('renews through one silent redirect when the iframe cannot see the Entra session', async ({
  on,
  page,
  entra,
}) => {
  await signIn(page, on);
  entra.refreshTokens = 'expired';
  entra.session = 'hidden-from-iframes';

  await page.reload();

  await expect(on(page).main.locators.userMenu).toBeVisible();
  await expect(on(page).list.row('Alpine Loop')()).toBeVisible();
  expect(topLevel(entra)).toEqual([
    { prompt: null, inIframe: false },
    { prompt: 'none', inIframe: false },
  ]);
});

test('renews silently after a browser restart dropped the cached account', async ({
  on,
  page,
  entra,
}) => {
  await signIn(page, on);
  // MSAL's cache key lives in a session cookie: a browser restart loses it, and the account with it.
  await page.context().clearCookies();

  await page.reload();

  await expect(on(page).main.locators.userMenu).toBeVisible();
  expect(topLevel(entra).at(-1)).toEqual({ prompt: 'none', inIframe: false });
});

test('asks once to sign in again when the Entra session has ended too, without looping', async ({
  on,
  page,
  entra,
}) => {
  await signIn(page, on);
  entra.refreshTokens = 'expired';
  entra.session = 'ended';

  await page.reload();

  const ended = on(page).main.locators.alerts.filter({ hasText: 'Your session has ended' });
  await expect(ended).toBeVisible();
  await expect(on(page).main.locators.buttons.login).toBeVisible();
  await expect(on(page).main.locators.userMenu).toBeHidden();

  await page.reload();
  await expect(on(page).main.locators.buttons.login).toBeVisible();
  expect(topLevel(entra).filter((visit) => visit.prompt === 'none')).toHaveLength(1);
});

test('signing out ends the session at Entra and stays signed out', async ({ on, page, entra }) => {
  await signIn(page, on);

  await on(page).main.do.logout();

  await expect.poll(() => entra.logoutVisits).toBe(1);
  await expect(on(page).main.locators.buttons.login).toBeVisible();

  await page.reload();
  await expect(on(page).main.locators.buttons.login).toBeVisible();
  expect(entra.authorizeVisits).toHaveLength(1);
});

// What closes by itself takes a step back in the history, which must not cancel the way to Entra.
test('signing out ends the session at Entra while tours are selected', async ({
  on,
  page,
  entra,
}) => {
  await signIn(page, on);
  await on(page).list.do.enterSelectMode();
  await on(page).list.row('Alpine Loop').do.click();

  await on(page).main.do.logout();

  await expect.poll(() => entra.logoutVisits).toBe(1);
  await expect(on(page).main.locators.buttons.login).toBeVisible();
});

test.describe('two riders at one browser', () => {
  const SECOND_RIDER = '44444444-4444-4444-8444-444444444444';

  /** The riders whose tokens this page sends to the API from now on, each once. */
  function ridersHeard(page: Page) {
    const tokens = new Set<string>();
    page.on('request', (request) => {
      const { authorization } = request.headers();
      if (authorization) tokens.add(authorization.replace('Bearer ', ''));
    });
    return () => [...tokens];
  }

  const refuse = (route: Route) =>
    json(route, { status: 401, body: { error: 'errors.unauthorized' } });

  test.use({ allowedConsoleErrors: { matching: [/status of 401/, /answered 401/] } });

  test('the second is who the API hears of, after a reload too', async ({ on, page, entra }) => {
    await signIn(page, on);
    await page.route('**/api/v1/tours', refuse);
    await page.reload();
    const ended = on(page).main.locators.alerts.filter({ hasText: 'Your session has ended' });
    await expect(ended).toBeVisible();
    await page.unroute('**/api/v1/tours', refuse);
    const heard = ridersHeard(page);
    entra.userId = SECOND_RIDER;

    await on(page).main.locators.buttons.login.click();
    await expect(on(page).list.row('Alpine Loop')()).toBeVisible();
    expect(heard()).toEqual([accessTokenOf(SECOND_RIDER)]);
    await page.reload();
    await expect(on(page).list.row('Alpine Loop')()).toBeVisible();

    expect(heard()).toEqual([accessTokenOf(SECOND_RIDER)]);
  });

  /** Signs the second rider in from a tab of its own; the first one's stays as it was. */
  async function signInElsewhere({ on, page, entra }: { on: On; page: Page; entra: FakeEntra }) {
    const otherTab = await page.context().newPage();
    const otherEntra = await fakeEntra(otherTab);
    await otherTab.route('**/api/v1/**', refuse);
    await otherTab.goto('/');
    const ended = on(otherTab).main.locators.alerts.filter({ hasText: 'Your session has ended' });
    await expect(ended).toBeVisible();
    otherEntra.userId = SECOND_RIDER;
    entra.userId = SECOND_RIDER;
    const heardOfOther = ridersHeard(otherTab);
    await on(otherTab).main.locators.buttons.login.click();
    await expect.poll(heardOfOther).toEqual([accessTokenOf(SECOND_RIDER)]);
  }

  test("the first one's open tab asks to sign in, and never acts as the second", async ({
    on,
    page,
    entra,
  }) => {
    await signIn(page, on);
    const heard = ridersHeard(page);
    await signInElsewhere({ on, page, entra });

    await on(page).list.row('Alpine Loop').do.click();

    await expect(on(page).main.locators.buttons.login).toBeVisible();
    expect(heard()).toEqual([]);
  });

  test("signing out in the first one's open tab leaves nobody signed in", async ({
    on,
    page,
    entra,
  }) => {
    await signIn(page, on);
    await signInElsewhere({ on, page, entra });

    await on(page).main.do.logout();

    await expect.poll(() => entra.logoutVisits).toBe(1);
    await expect(on(page).main.locators.buttons.login).toBeVisible();
    await page.reload();
    await expect(on(page).main.locators.buttons.login).toBeVisible();
    await expect(on(page).list.row('Alpine Loop')()).toHaveCount(0);
  });
});

test.describe('one rider in two tabs', () => {
  test.use({ allowedConsoleErrors: { matching: [/answered 401/] } });

  test('a session ended in another tab is not brought back by this one', async ({
    on,
    page,
    entra,
  }) => {
    await signIn(page, on);
    const otherTab = await page.context().newPage();
    const otherEntra = await fakeEntra(otherTab);
    await mockApi(otherTab, []);
    await otherTab.goto('/');
    await expect(on(otherTab).main.locators.userMenu).toBeVisible();
    await on(otherTab).main.do.logout();
    await expect.poll(() => otherEntra.logoutVisits).toBe(1);
    await expect(on(otherTab).main.locators.buttons.login).toBeVisible();
    const visits = entra.authorizeVisits.length;

    await on(page).list.row('Alpine Loop').do.click();

    await expect(on(page).main.locators.buttons.login).toBeVisible();
    expect(entra.authorizeVisits).toHaveLength(visits);
  });
});
