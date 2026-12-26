import type { Locator, Page } from '@playwright/test';
import { expect, staticTest } from '../fixtures/api-mocks';

// The privacy notice (#542): a page of its own, linked wherever a rider decides what to share.

async function openedNotice(page: Page, link: Locator): Promise<Page> {
  const [notice] = await Promise.all([page.context().waitForEvent('page'), link.click()]);
  await notice.waitForLoadState();
  return notice;
}

staticTest('the header, help and profile link the privacy notice', async ({ on, page }) => {
  await page.goto('/');
  await expect(on(page).main.locators.userMenu).toBeVisible();

  const fromHeader = await openedNotice(page, on(page).main.locators.privacyLinks.header);
  await expect(on(fromHeader).privacy.locators.title).toHaveText('Privacy notice');
  await fromHeader.close();

  await on(page).main.do.openHelp();
  const fromHelp = await openedNotice(page, on(page).modal.help.locators.privacyLink);
  await expect(on(fromHelp).privacy.locators.title).toHaveText('Privacy notice');
  await fromHelp.close();
  await on(page).modal.help.do.close();

  await on(page).main.do.openProfile();
  const fromProfile = await openedNotice(page, on(page).modal.profile.locators.privacyLink);
  await expect(on(fromProfile).privacy.locators.title).toHaveText('Privacy notice');
});

staticTest('the sign-in prompt links the notice before anyone signs in', async ({ on, page }) => {
  await page.goto('/');
  await expect(on(page).main.locators.userMenu).toBeVisible();
  await on(page).main.do.logout();
  await expect(on(page).main.locators.authPrompt).toBeVisible();

  const notice = await openedNotice(page, on(page).main.locators.privacyLinks.signIn);

  await expect(on(notice).privacy.locators.title).toHaveText('Privacy notice');
  await expect(on(notice).privacy.locators.controller).toBeVisible();
  await expect(on(notice).privacy.locators.contact).toHaveAttribute(
    'href',
    'mailto:info@nobuddy.org',
  );
  await expect(on(notice).privacy()).toContainText(
    'an admin page that shows the name, joining date and used space of each rider',
  );
  await on(notice).a11y.check('privacy notice');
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

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: { width: 360, height: 740 } });

  staticTest('the header leaves the link to help, sign-in and profile', async ({ on, page }) => {
    await page.goto('/');
    await expect(on(page).main.locators.userMenu).toBeVisible();

    await expect(on(page).main.locators.privacyLinks.header).toBeHidden();
    await on(page).main.do.openHelp();
    await expect(on(page).modal.help.locators.privacyLink).toBeVisible();
  });
});
