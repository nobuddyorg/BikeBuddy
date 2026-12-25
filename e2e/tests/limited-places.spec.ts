import type { Page } from '@playwright/test';
import { expect, json, mockMe, mockPhoto, mockTour, staticTest } from '../fixtures/api-mocks';
import { accessTokenOf, fakeEntra } from '../fixtures/fake-entra';
import { RIDERS_FULL, RIDERS_PAUSED } from '../fixtures/rider-api';

// Places and space are limited: what that means before the sign-in, for whoever finds no place,
// and for whoever has used up their space.

const HOST_YOUR_OWN =
  'https://github.com/nobuddyorg/BikeBuddy/blob/main/docs/how-to/host-your-own.md';
const MEGABYTE = 1024 ** 2;

const refuseWith = (page: Page, body: { error: string }) =>
  page.route('**/api/v1/me', (route) => json(route, { status: 403, body }));

staticTest('the sign-in prompt says so beforehand', async ({ on, page }) => {
  await page.goto('/');
  await on(page).main.do.logout();

  await expect(on(page).main.locators.authPrompt).toContainText(
    'Places and storage space are limited.',
  );
  await expect(on(page).main.locators.hostingLink).toHaveAttribute('href', HOST_YOUR_OWN);
  await on(page).a11y.check('sign-in prompt');
});

staticTest.describe('without a place', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of (401|403|500)/] } });

  for (const { answer, reason } of [
    { answer: RIDERS_FULL, reason: 'BikeBuddy is full: every place for riders is taken.' },
    { answer: RIDERS_PAUSED, reason: "BikeBuddy isn't taking new riders at the moment." },
  ]) {
    staticTest(`the dialog says why and stays: ${answer.error}`, async ({ on, page }) => {
      await refuseWith(page, answer);
      await page.goto('/');

      const { refusal } = on(page).modal;
      await expect(refusal.locators.reason).toHaveText(reason);
      await expect(refusal.locators.hostingLink).toHaveAttribute('href', HOST_YOUR_OWN);
      await on(page).a11y.check('no place');
      await refusal.do.clickBackdrop();
      await expect(refusal()).toBeVisible();

      await refusal.do.close();
      await expect(on(page).main.locators.authPrompt).toBeVisible();
      await expect(on(page).main.locators.userMenu).toBeHidden();
    });
  }

  staticTest(
    'the sign-in account can go, once this browser is signed out',
    async ({ on, page }) => {
      const entra = await fakeEntra(page);
      await page.route('**/api/v1/health', (route) => json(route, { body: { status: 'ok' } }));
      await refuseWith(page, RIDERS_FULL);
      const sent: (string | undefined)[] = [];
      await page.route('**/api/v1/account', (route) => {
        sent.push(`${route.request().method()} ${route.request().headers().authorization}`);
        return route.fulfill({ status: 204 });
      });
      await page.goto('/');
      await on(page).main.locators.buttons.login.click();
      const { refusal } = on(page).modal;
      await expect(refusal()).toBeVisible();
      await expect(on(page).main.locators.buttons.login).toBeVisible();

      await refusal.do.deleteSignInAccount();

      await expect(refusal.locators.status).toHaveText(
        'Your sign-in account will be deleted within a day.',
      );
      await expect(refusal.locators.buttons.deleteSignInAccount).toBeHidden();
      await expect(refusal.locators.buttons.close).toBeFocused();
      expect(sent).toEqual([`DELETE Bearer ${accessTokenOf(entra.userId)}`]);

      // Nothing signs them in again by itself.
      await page.reload();
      await expect(on(page).main.locators.authPrompt).toBeVisible();
      await expect(refusal()).toBeHidden();
      expect(entra.authorizeVisits).toHaveLength(1);
    },
  );

  staticTest.describe('on a small phone, in the language with the longest words', () => {
    staticTest.use({ locale: 'pt-PT', viewport: { width: 320, height: 568 } });

    staticTest('nothing runs out of the dialog', async ({ on, page }) => {
      await refuseWith(page, RIDERS_FULL);
      await page.goto('/');
      const { card, buttons } = on(page).modal.refusal.locators;
      await expect(buttons.deleteSignInAccount).toHaveText(
        'Eliminar a minha conta de início de sessão',
      );

      const overflow = await card.evaluate((element) => element.scrollWidth - element.clientWidth);
      expect(overflow).toBe(0);
    });
  });

  staticTest('a 403 that is not about places takes nobody’s session', async ({ on, page }) => {
    await fakeEntra(page);
    await page.route('**/api/v1/health', (route) => json(route, { body: { status: 'ok' } }));
    let refusals = 0;
    await page.route('**/api/v1/me', async (route) => {
      await route.fulfill({
        status: 403,
        contentType: 'text/html',
        body: '<h1>Web app stopped</h1>',
      });
      refusals += 1;
    });
    await page.goto('/');
    await on(page).main.locators.buttons.login.click();
    await expect.poll(() => refusals).toBe(1);

    // Opening the profile asks again: by its answer, the first one has been dealt with.
    await on(page).main.do.openProfile();
    await expect.poll(() => refusals).toBe(2);

    await expect(on(page).modal.profile()).toBeVisible();
    await expect(on(page).modal.refusal()).toBeHidden();
    await expect(on(page).main.locators.userMenu).toBeVisible();
  });

  staticTest('a deletion that failed can be tried again', async ({ on, page }) => {
    await refuseWith(page, RIDERS_FULL);
    await page.route('**/api/v1/account', (route) => route.fulfill({ status: 204 }));
    await page.route(
      '**/api/v1/account',
      (route) => json(route, { status: 500, body: { error: 'errors.unexpected' } }),
      { times: 1 },
    );
    await page.goto('/');
    const { refusal } = on(page).modal;

    await refusal.do.deleteSignInAccount();
    await expect(refusal.locators.error).toHaveText('Something went wrong. Please try again.');
    await refusal.do.deleteSignInAccount();

    await expect(refusal.locators.status).toContainText('within a day');
    await expect(refusal.locators.error).toBeHidden();
  });
});

staticTest('the profile counts the space afresh each time', async ({ on, page }) => {
  await mockMe(page, { space: { usedBytes: 12.3 * MEGABYTE, limitBytes: 250 * MEGABYTE } });
  await page.goto('/');
  await expect(on(page).main.locators.userMenu).toBeVisible();
  await mockMe(page, { space: { usedBytes: 40 * MEGABYTE, limitBytes: 250 * MEGABYTE } });

  await on(page).main.do.openProfile();

  await expect(on(page).modal.profile.locators.space).toHaveText('40 MB of 250 MB used');
  await on(page).a11y.check('profile');
});

staticTest.describe('while the API refuses', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of 401/] } });

  staticTest('the profile stays open, with the last numbers', async ({ on, page }) => {
    await mockMe(page, { space: { usedBytes: 40 * MEGABYTE, limitBytes: 250 * MEGABYTE } });
    await page.goto('/');
    await expect(on(page).main.locators.userMenu).toBeVisible();
    await page.route('**/api/v1/me', (route) =>
      json(route, { status: 401, body: { error: 'errors.unauthorized' } }),
    );

    await Promise.all([page.waitForResponse('**/api/v1/me'), on(page).main.do.openProfile()]);

    await expect(on(page).modal.profile.locators.space).toHaveText('40 MB of 250 MB used');
    await expect(on(page).modal.profile()).toBeVisible();
    await expect(on(page).main.locators.alerts).toHaveCount(0);
  });
});

staticTest.describe('with the space used up', () => {
  staticTest.use({
    allowedConsoleErrors: { matching: [/status of 400/] },
    mockAccount: {
      tours: [mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Alpine Loop' })],
    },
  });

  const FULL = { status: 400, body: { error: 'errors.storageLimit' } };
  const ride = (name: string) => ({
    name,
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from('<gpx></gpx>'),
  });

  staticTest.beforeEach(async ({ page }) => {
    await page.route('**/api/v1/tours', (route) =>
      route.request().method() === 'POST' ? json(route, FULL) : route.fallback(),
    );
    await page.route('**/api/v1/tours/*/images', (route) => json(route, FULL));
    await page.goto('/');
  });

  staticTest('an upload leads to a copy of one’s own', async ({ on, page }) => {
    const { main, modal } = on(page);
    await main.do.openUpload();
    await modal.upload.do.pickFile(ride('ride.gpx'));
    await expect(modal.upload.locators.hostingLink).toBeHidden();
    await modal.upload.do.submit();

    await expect(modal.upload.locators.error).toContainText('Delete tours or photos');
    await expect(modal.upload.locators.hostingLink).toHaveAttribute('href', HOST_YOUR_OWN);

    await modal.upload.do.pickFiles([ride('one.gpx'), ride('two.gpx')]);
    await expect(modal.upload.locators.hostingLink).toBeHidden();
    await modal.upload.do.submit();
    await expect(modal.upload.locators.error).toContainText('1 file was not uploaded');
    await expect(modal.upload.locators.hostingLink).toBeVisible();
  });

  staticTest('so does a photo', async ({ on, page }) => {
    const { detail, list } = on(page);
    await list.row('Alpine Loop').do.click();
    await detail.do.addPhotos([
      { name: 'one.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('one') },
      { name: 'two.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('two') },
    ]);

    await expect(detail.locators.photos.errorTiles).toHaveCount(2);
    await expect(detail.locators.photos.error).toContainText('Delete tours or photos');
    await expect(detail.locators.photos.hostingLink).toHaveAttribute('href', HOST_YOUR_OWN);

    // Room was made meanwhile.
    await page.route('**/api/v1/tours/*/images', (route) =>
      json(route, { status: 201, body: mockPhoto({ id: 'photo-1' }) }),
    );
    await detail.do.retryPhoto();
    await expect(detail.locators.photos.errorTiles).toHaveCount(1);
    await expect(detail.locators.photos.error).toBeHidden();
    await expect(detail.locators.photos.hostingLink).toBeHidden();
  });
});
