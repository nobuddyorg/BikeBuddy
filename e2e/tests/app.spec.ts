import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { messagesIn } from '../fixtures/planner-journeys';
import { boxOf } from '../geometry';

const english = messagesIn('en');

const ALPINE = mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Alpine Loop' });

// The static frontend in devMode against the mocked API of an account with no tours.

staticTest.describe('BikeBuddy static UI', () => {
  staticTest.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  staticTest('loads and auto signs in (dev mode)', async ({ on, page }) => {
    await expect(page).toHaveTitle(/BikeBuddy/);
    await expect(on(page).map()).toBeVisible();
    await expect(on(page).main.locators.userMenu).toBeVisible();
    await expect(on(page).main.locators.buttons.login).toBeHidden();
    await expect(on(page).places.locators.buttons.add).toBeEnabled();
    await expect(on(page).main.locators.authPrompt).toBeHidden();
    await on(page).a11y.check('signed in, empty list');
  });

  staticTest('an unknown address leads back to the app', async ({ on, page }) => {
    await page.goto('/404.html');

    await expect(page).toHaveURL('/');
    await expect(on(page).main.locators.userMenu).toBeVisible();
  });

  staticTest('shows the empty state when there are no tours', async ({ on, page }) => {
    await expect(on(page).list.locators.empty).toBeVisible();
    await expect(on(page).list.locators.count).toHaveText('0');
  });

  staticTest.describe('when the tour load fails', () => {
    const load = { failing: true };

    staticTest.use({ allowedConsoleErrors: { matching: [/status of 500/] } });

    staticTest.beforeEach(async ({ page }) => {
      load.failing = true;
      await page.route('**/api/v1/tours', (route) =>
        load.failing
          ? route.fulfill({ status: 500, contentType: 'application/json', body: '{}' })
          : route.fallback(),
      );
      await page.reload();
    });

    staticTest('shows a retry-able error, and recovers', async ({ on, page }) => {
      await expect(on(page).list.locators.loadError).toBeVisible();
      await expect(on(page).list.locators.empty).toBeHidden();
      // Said once: beside the list the map does not repeat it.
      await expect(on(page).map.locators.loadError).toBeHidden();
      await on(page).a11y.check('tour load error');

      load.failing = false;
      await on(page).list.do.retryLoad();

      await expect(on(page).list.locators.loadError).toBeHidden();
      await expect(on(page).list.locators.empty).toBeVisible();
    });

    staticTest.describe('of an account with tours', () => {
      staticTest.use({ mockAccount: { tours: [ALPINE] } });

      staticTest('its tab says so instead of counting none', async ({ on, page }) => {
        const { done, toursFailedMark } = on(page).tabs.locators;
        const { count, buttons } = on(page).list.locators;
        await expect(buttons.retry).toBeVisible();
        expect((await boxOf(buttons.retry)).height).toBeGreaterThanOrEqual(44);

        await on(page).tabs.do.showPlanned();
        await expect(toursFailedMark).toBeVisible();
        await expect(count).toBeHidden();
        await expect(done).toHaveAccessibleName(
          `${english['sidebar.tabDone']} ${english['sidebar.loadError']}`,
        );
        await on(page).a11y.check('planned tab, tours not loaded');

        load.failing = false;
        await on(page).tabs.do.showDone();
        await on(page).list.do.retryLoad();

        await expect(toursFailedMark).toBeHidden();
        await expect(count).toHaveText('1');
      });

      staticTest('the keyboard goes on in the list', async ({ on, page }) => {
        const { retry } = on(page).list.locators.buttons;
        await expect(retry).toBeVisible();
        const failedAgain = page.waitForResponse((response) => response.status() === 500);
        await retry.press('Enter');
        await failedAgain;
        await expect(retry).toBeFocused();

        load.failing = false;
        await retry.press('Enter');

        await expect(on(page).list.row(ALPINE.name).locators.content).toBeFocused();
      });
    });
  });

  staticTest('upload modal opens, rejects a non-GPX file, and closes', async ({ on, page }) => {
    await on(page).main.do.openUpload();
    await expect(on(page).modal.upload()).toBeVisible();
    // The file first, and no keyboard over it on a phone.
    await expect(on(page).modal.upload.locators.dropzone).toBeFocused();

    await on(page).modal.upload.do.pickFile({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not a gpx'),
    });
    await expect(on(page).modal.upload.locators.error).toBeVisible();
    await expect(on(page).modal.upload.locators.error).toContainText('.gpx');
    await on(page).a11y.check('upload modal with a file error');

    await on(page).modal.upload.do.close();
    await expect(on(page).modal.upload()).toBeHidden();
  });

  staticTest('upload modal accepts a .gpx file (enables submit)', async ({ on, page }) => {
    await on(page).main.do.openUpload();
    await on(page).modal.upload.do.pickFile({
      name: 'ride.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from('<?xml version="1.0"?><gpx></gpx>'),
    });
    await expect(on(page).modal.upload.locators.batchRows).toContainText('ride.gpx');
    await expect(on(page).modal.upload.locators.buttons.submit).toBeEnabled();
    await expect(on(page).modal.upload.locators.error).toBeHidden();
  });

  staticTest('upload modal takes a dropped .gpx file', async ({ on, page }) => {
    await on(page).main.do.openUpload();

    await on(page).modal.upload.do.dropGpx('ride.gpx');

    await expect(on(page).modal.upload.locators.batchRows).toContainText('ride.gpx');
    await expect(on(page).modal.upload.locators.buttons.submit).toBeEnabled();
  });

  staticTest('profile modal shows the signed-in user and closes', async ({ on, page }) => {
    await on(page).main.do.openProfile();
    await expect(on(page).modal.profile()).toBeVisible();
    await expect(on(page).modal.profile.locators.email).toContainText('@');
    await on(page).a11y.check('profile modal');
    await on(page).modal.profile.do.close();
    await expect(on(page).modal.profile()).toBeHidden();
  });

  staticTest('sign out returns to the signed-out state', async ({ on, page }) => {
    await on(page).main.do.logout();
    await expect(on(page).main.locators.buttons.login).toBeVisible();
    await expect(on(page).main.locators.userMenu).toBeHidden();
    await expect(on(page).main.locators.authPrompt).toBeVisible();
    await on(page).a11y.check('signed out');
  });

  staticTest(
    'signed out, the page says what BikeBuddy is and shows no dead controls',
    async ({ on, page }) => {
      await on(page).main.do.logout();

      await expect(on(page).main.locators.authPitchTitle).toHaveText('Your rides, on one map');
      await expect(on(page).main.locators.authPrompt).toContainText(
        'Rides, photos and routes on one map',
      );
      await expect(on(page).main.locators.authPrompt).toContainText('Microsoft');
      // Nothing that would silently ignore a click, nor a 0 that reads as "no tours".
      await expect(on(page).places()).toBeHidden();
      await expect(on(page).main.locators.buttons.stats).toBeHidden();
      await expect(on(page).list.locators.count).toBeHidden();
    },
  );

  staticTest('signed out, the language can still be chosen', async ({ on, page }) => {
    await on(page).main.do.logout();
    await expect(on(page).main.locators.signedOutLanguage).toHaveValue('en');

    await on(page).main.locators.signedOutLanguage.selectOption('de');

    await expect(on(page).main.locators.authPitchTitle).toHaveText(/Touren auf einer Karte$/);
    await expect(on(page).main.locators.signedOutLanguage).toHaveValue('de');
  });

  staticTest('help modal explains the app and closes', async ({ on, page }) => {
    await on(page).main.do.openHelp();
    await expect(on(page).modal.help()).toBeVisible();
    await expect(on(page).modal.help()).toContainText('How to use BikeBuddy');
    await expect(on(page).modal.help()).toContainText('Upload GPX');
    await on(page).a11y.check('help modal');
    await on(page).modal.help.do.close();
    await expect(on(page).modal.help()).toBeHidden();
  });

  staticTest('modals close on Escape and restore focus to the opener', async ({ on, page }) => {
    await on(page).main.locators.buttons.help.focus();
    await on(page).main.do.openHelp();
    await expect(on(page).modal.help()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(on(page).modal.help()).toBeHidden();
    await expect(on(page).main.locators.buttons.help).toBeFocused();
  });

  staticTest('expand toggle collapses the list column', async ({ on, page }) => {
    await expect(on(page).main.locators.sidebar).toBeVisible();
    await on(page).main.do.toggleSidebar();
    await expect(on(page).main.locators.sidebar).toBeHidden();
    await on(page).main.do.toggleSidebar();
    await expect(on(page).main.locators.sidebar).toBeVisible();
  });

  staticTest.describe('on a phone', () => {
    // Sized before the beforeEach load: a second load would cut off the first one's requests.
    staticTest.use({ viewport: { width: 375, height: 720 } });

    staticTest(
      'mobile viewport: layout stays usable with no horizontal overflow',
      async ({ on, page }) => {
        // On a phone the list is the home screen; the map waits behind the FAB.
        await expect(on(page).main.locators.sidebar).toBeVisible();
        await expect(on(page).list.locators.empty).toBeVisible();
        await expect(on(page).main.locators.userMenu).toBeVisible();
        const overflows = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        );
        expect(overflows).toBe(false);
        await on(page).a11y.check('mobile list');
      },
    );

    staticTest(
      'signed out, the phone page pitches the app above the sign-in',
      async ({ on, page }) => {
        await on(page).main.do.logout();
        await expect(on(page).main.locators.authPitchTitle).toBeInViewport();
        await expect(on(page).main.locators.buttons.login).toBeVisible();
        await on(page).a11y.check('signed out on a phone');
      },
    );

    staticTest(
      'every form field is at least 16px, so iOS does not zoom in on focus',
      async ({ on, page }) => {
        await expect(on(page).main.locators.userMenu).toBeVisible();
        const tooSmall = await on(page)
          .main()
          .evaluate((body) =>
            [...body.querySelectorAll('input, textarea, select')]
              .filter((field) => parseFloat(getComputedStyle(field).fontSize) < 16)
              .map((field) => field.id || field.outerHTML),
          );
        expect(tooSmall).toEqual([]);
      },
    );
  });
});
