import type { Page } from '@playwright/test';
import { expect, json, mockMe, mockRiders, staticTest } from '../fixtures/api-mocks';
import { createRiderApi, mockRider, NOT_ADMIN, type RiderApi } from '../fixtures/rider-api';
import { boxOf } from '../geometry';

// The page of whoever runs BikeBuddy. Whether somebody may see it is the server's decision
// (functions/test/integration/admin.test.js); here, what the page makes of the answers.

const MEGABYTE = 1024 ** 2;

const test = staticTest.extend<{ riderApi: RiderApi }>({
  riderApi: [
    async ({ page }, use) => {
      const riderApi = createRiderApi({
        riders: [
          mockRider({ id: 'admin', name: 'Local Dev', usedBytes: MEGABYTE, isAdmin: true }),
          mockRider({ id: 'ada|1', name: 'Ada', usedBytes: 250 * MEGABYTE }),
          mockRider({ id: 'new', joinedAt: '2026-03-04T10:00:00.000Z' }),
        ],
      });
      await mockMe(page, { isAdmin: true });
      await mockRiders(page, riderApi);
      await use(riderApi);
    },
    { auto: true },
  ],
});

type On = Parameters<Parameters<typeof test>[2]>[0]['on'];

async function openFromProfile({ on, page }: { on: On; page: Page }) {
  await page.goto('/');
  await on(page).main.do.openProfile();
  await on(page).modal.profile.do.openAdminPage();
  await expect(on(page).admin.locators.content).toBeVisible();
}

test('lists the riders by used space, and the limits', async ({ on, page }) => {
  await openFromProfile({ on, page });

  const { admin } = on(page);
  await expect(on(page).modal.profile()).toBeHidden();
  await expect(admin.locators.riderNames).toHaveText(['Ada', 'Local Dev', 'No name yet']);
  await expect(admin.locators.places).toHaveText('3 of 20 accounts taken');
  await expect(admin.rider('Ada').locators.used).toHaveText('250 MB of 250 MB used');
  await expect(admin.rider('Local Dev').locators.used).toHaveText('1 MB of 5 GB used');
  await expect(admin.rider('Local Dev')()).toContainText('Admin');
  await expect(admin.rider('Local Dev').locators.moreSpace).toHaveCount(0);
  await expect(admin.rider('No name yet')()).toContainText('Joined 4 Mar 2026');
  await expect(admin.locators.riderLimit).toHaveValue('20');
  await expect(admin.locators.spaceLimit).toHaveValue('250');
});

test('gives a rider more space, and takes it back by keyboard', async ({ on, page, riderApi }) => {
  await openFromProfile({ on, page });
  const { used, moreSpace } = on(page).admin.rider('Ada').locators;
  await expect(moreSpace).toHaveAccessibleName('Ada More space (5 GB)');

  await moreSpace.click();
  await expect(used).toHaveText('250 MB of 5 GB used');
  expect(riderApi.list().body.riders.map(({ moreSpace }) => moreSpace)).toEqual([
    false,
    true,
    false,
  ]);

  await page.keyboard.press('Space');
  await expect(used).toHaveText('250 MB of 250 MB used');
  await expect(moreSpace).toBeFocused();
});

test('changes the limits and pauses new riders', async ({ on, page, riderApi }) => {
  await openFromProfile({ on, page });
  const { admin, main } = on(page);

  await admin.do.setLimits({ riders: '30', megabytes: '500' });
  await admin.do.togglePause();
  await expect.poll(() => riderApi.limits().paused).toBe(true);
  // The pause was stored on its own: what is typed stays, and is not saved with it.
  await expect(admin.locators.riderLimit).toHaveValue('30');
  await expect(admin.locators.places).toHaveText('3 of 20 accounts taken');

  await admin.do.saveLimits();

  await expect(main.locators.toasts).toHaveText('Limits saved.');
  await expect(admin.locators.places).toHaveText('3 of 30 accounts taken');
  await expect(admin.rider('Ada').locators.used).toHaveText('250 MB of 500 MB used');
  expect(riderApi.limits()).toEqual({
    riderLimit: 30,
    spaceLimitBytes: 500 * MEGABYTE,
    paused: true,
  });
});

test('reopened while a save is on its way, shows what was saved', async ({ on, page }) => {
  await openFromProfile({ on, page });
  const { admin } = on(page);
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/v1/admin/limits', async (route) => {
    await released;
    await route.fallback();
  });
  await admin.do.setLimits({ riders: '30', megabytes: '250' });
  await admin.do.saveLimits();
  await admin.do.close();

  await on(page).main.do.openProfile();
  await on(page).modal.profile.do.openAdminPage();
  release();

  await expect(admin.locators.places).toHaveText('3 of 30 accounts taken');
  await expect(admin.locators.riderLimit).toHaveValue('30');
});

test('sends no limit out of bounds', async ({ on, page, riderApi }) => {
  await openFromProfile({ on, page });

  await on(page).admin.do.setLimits({ riders: '1000', megabytes: '250' });
  await on(page).admin.do.saveLimits();

  await expect(on(page).admin.locators.riderLimit).toBeFocused();
  expect(riderApi.limits().riderLimit).toBe(20);
});

test('has an address: Back closes it, a reload opens it again', async ({ on, page }) => {
  await openFromProfile({ on, page });
  await expect(page).toHaveURL(/#\/admin$/);

  await page.reload();
  await expect(on(page).admin.locators.content).toBeVisible();
  await expect(on(page).admin.locators.title).toBeFocused();

  await page.goBack();
  await expect(on(page).admin()).toBeHidden();
  await expect(page).not.toHaveURL(/#/);
});

test('Escape closes it, and nobody’s data stays in the page', async ({ on, page }) => {
  await openFromProfile({ on, page });

  await page.keyboard.press('Escape');

  await expect(on(page).admin()).toBeHidden();
  await expect(on(page).admin.locators.riderNames).toHaveCount(0);
  await expect(page).not.toHaveURL(/#/);
  await expect(on(page).main.locators.buttons.profile).toBeFocused();
});

test.describe('when a request is refused', () => {
  test.use({
    allowedConsoleErrors: { matching: [/status of (403|404|409|500)/] },
  });

  test('limits changed on another device are shown instead', async ({ on, page, riderApi }) => {
    await openFromProfile({ on, page });
    riderApi.changeElsewhere({ riderLimit: 25 });

    await on(page).admin.do.setLimits({ riders: '30', megabytes: '250' });
    await on(page).admin.do.saveLimits();

    await expect(on(page).main.locators.alerts).toContainText('You now see the current ones');
    await expect(on(page).admin.locators.riderLimit).toHaveValue('25');
    expect(riderApi.limits().riderLimit).toBe(25);
  });

  test('a switch that was not stored goes back', async ({ on, page }) => {
    await openFromProfile({ on, page });
    const failed = { status: 500, body: { error: 'errors.unexpected' } };
    await page.route('**/api/v1/admin/limits', (route) => json(route, failed));
    await page.route('**/api/v1/admin/riders/*', (route) => json(route, failed));

    await on(page).admin.do.togglePause();
    await expect(on(page).main.locators.alerts).toContainText('Something went wrong');
    await expect(on(page).admin.locators.pause).not.toBeChecked();

    const { moreSpace } = on(page).admin.rider('Ada').locators;
    await moreSpace.click();
    await expect(moreSpace).not.toBeChecked();
  });

  test('a rider who left meanwhile leaves the list, and the keyboard its place', async ({
    on,
    page,
    riderApi,
  }) => {
    await openFromProfile({ on, page });
    riderApi.leave('ada|1');

    await on(page).admin.rider('Ada').locators.moreSpace.focus();
    await page.keyboard.press('Space');

    await expect(on(page).main.locators.alerts).toContainText('This rider is no longer here.');
    await expect(on(page).admin.locators.riderNames).toHaveText(['Local Dev', 'No name yet']);
    await expect(on(page).admin.locators.places).toHaveText('2 of 20 accounts taken');
    await expect(on(page).admin.locators.title).toBeFocused();
  });

  test('a failed list can be asked for again', async ({ on, page, riderApi }) => {
    await page.route(
      '**/api/v1/admin/riders',
      (route) => json(route, { status: 500, body: { error: 'errors.unexpected' } }),
      { times: 1 },
    );
    await page.goto('/#/admin');
    await expect(on(page).admin.locators.problem).toContainText('Something went wrong');

    await on(page).admin.do.retry();

    await expect(on(page).admin.locators.riderNames).toHaveCount(
      riderApi.list().body.riders.length,
    );
    await expect(on(page).admin.locators.title).toBeFocused();
  });

  staticTest('somebody else is offered nothing, and told so', async ({ on, page }) => {
    await page.route('**/api/v1/admin/riders', (route) =>
      json(route, { status: 403, body: NOT_ADMIN }),
    );

    await page.goto('/#/admin');

    const { admin, main, modal } = on(page);
    await expect(admin.locators.problem).toHaveText(
      'This page is only for the person who runs BikeBuddy.',
    );
    await expect(admin.locators.buttons.retry).toBeHidden();
    await expect(admin.locators.content).toBeHidden();
    await admin.do.close();
    await main.do.openProfile();
    await expect(modal.profile.locators.space).toHaveText('0 MB of 5 GB used');
    await expect(modal.profile.locators.buttons.admin).toBeHidden();
  });
});

// On a phone the page takes the whole width, and what is in it keeps 16px to the edge.
for (const { colorScheme, width, height, besideCard, insideCard } of [
  { colorScheme: 'light', width: 320, height: 568, besideCard: 0, insideCard: 15.5 },
  { colorScheme: 'dark', width: 1280, height: 800, besideCard: 15.5, insideCard: 15.5 },
] as const) {
  test.describe(`${colorScheme}, ${width} px wide`, () => {
    test.use({ colorScheme, viewport: { width, height } });

    test('has no accessibility violation and nothing cut off', async ({ on, page }) => {
      await openFromProfile({ on, page });

      await on(page).a11y.check('admin page');

      const card = await boxOf(on(page).admin.locators.card);
      const content = await boxOf(on(page).admin.locators.content);
      expect(card.x).toBeGreaterThanOrEqual(besideCard);
      expect(card.x + card.width).toBeLessThanOrEqual(width - besideCard);
      expect(content.x - card.x).toBeGreaterThanOrEqual(insideCard);
      const overflow = await on(page).admin.locators.card.evaluate(
        (element) => element.scrollWidth - element.clientWidth,
      );
      expect(overflow).toBe(0);
    });
  });
}
