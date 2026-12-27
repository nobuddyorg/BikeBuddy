import { expect, staticTest } from '../fixtures/api-mocks';

// The privacy notice (#542): a page of its own, linked wherever a rider decides what to share.

staticTest('help and the profile link the privacy notice', async ({ on, page }) => {
  await page.goto('/');
  await expect(on(page).main.locators.userMenu).toBeVisible();

  await on(page).main.do.openHelp();
  await on(page).modal.help.locators.privacyLink.click();
  await expect(on(page).privacy.locators.title).toHaveText('Privacy notice');
  // In the app, whose way back leads to where the rider was.
  expect(page.context().pages()).toHaveLength(1);
  await on(page).privacy.locators.back.click();
  await expect(on(page).main.locators.userMenu).toBeVisible();

  await on(page).main.do.openProfile();
  await on(page).modal.profile.locators.privacyLink.click();
  await expect(on(page).privacy.locators.title).toHaveText('Privacy notice');
  await on(page).privacy.locators.back.click();
  await expect(on(page).modal.profile()).toBeVisible();
  await expect(on(page).modal.profile.locators.privacyLink).toBeFocused();
});

staticTest('in a tab of its own the arrow leads to the app', async ({ on, page, context }) => {
  await page.goto('/');
  await on(page).main.do.openHelp();
  const opened = context.waitForEvent('page');
  await on(page).modal.help.locators.privacyLink.click({ button: 'middle' });
  const tab = await opened;
  await expect(on(tab).privacy.locators.title).toHaveText('Privacy notice');

  await on(tab).privacy.locators.back.click();

  await expect(tab).toHaveURL('/');
});

staticTest('the sign-in prompt links the notice before anyone signs in', async ({ on, page }) => {
  await page.goto('/');
  await expect(on(page).main.locators.userMenu).toBeVisible();
  await on(page).main.do.logout();
  await expect(on(page).main.locators.authPrompt).toBeVisible();

  await on(page).main.locators.privacyLinks.signIn.click();

  await expect(on(page).privacy.locators.title).toHaveText('Privacy notice');
  await expect(on(page).privacy.locators.controller).toBeVisible();
  await expect(on(page).privacy.locators.contact).toHaveAttribute(
    'href',
    'mailto:info@nobuddy.org',
  );
  await expect(on(page).privacy()).toContainText(
    'an admin page that shows the name, joining date and used space of each rider',
  );
  await on(page).a11y.check('privacy notice');
});

const LEGAL_NOTICE = 'https://nobuddy.org/about';

staticTest('help, profile and sign-in prompt link the legal notice', async ({ on, page }) => {
  await page.goto('/');
  await expect(on(page).main.locators.userMenu).toBeVisible();

  await on(page).main.do.openHelp();
  await expect(on(page).modal.help.locators.legalLink).toHaveText('Legal notice');
  await expect(on(page).modal.help.locators.legalLink).toHaveAttribute('href', LEGAL_NOTICE);
  await on(page).a11y.check('help with its links');
  await on(page).modal.help.do.close();

  await on(page).main.do.openProfile();
  await expect(on(page).modal.profile.locators.legalLink).toBeVisible();
  await expect(on(page).modal.profile.locators.legalLink).toHaveAttribute('href', LEGAL_NOTICE);
  await on(page).a11y.check('profile with its links');
  await on(page).modal.profile.do.close();

  await on(page).main.do.logout();
  await expect(on(page).main.locators.legalLink).toBeVisible();
  await expect(on(page).main.locators.legalLink).toHaveAttribute('href', LEGAL_NOTICE);
  await on(page).a11y.check('sign-in prompt with its links');
});

staticTest.describe('in German', () => {
  staticTest.use({ locale: 'de-DE' });

  staticTest('the legal notice is called Impressum', async ({ on, page }) => {
    await page.goto('/');
    await expect(on(page).main.locators.userMenu).toBeVisible();
    await on(page).main.do.openProfile();

    await expect(on(page).modal.profile.locators.legalLink).toHaveText('Impressum');
  });

  staticTest('the notice reads in the rider’s language and leads back', async ({ on, page }) => {
    await page.goto('/privacy.html');

    await expect(on(page).privacy.locators.title).toHaveText('Datenschutzhinweis');
    await expect(page).toHaveTitle('Datenschutzhinweis · BikeBuddy');
    await on(page).privacy.locators.back.click();
    await expect(on(page).main.locators.userMenu).toBeVisible();
  });
});
