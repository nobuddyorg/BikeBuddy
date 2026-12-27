import type { Page } from '@playwright/test';
import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { gate, messagesIn } from '../fixtures/planner-journeys';
import { RECORDING, acceptRide } from '../fixtures/ride-upload';

// What a dialog tells a rider who does not see it, and where it keeps the keyboard.

const english = messagesIn('en');

const RIDE = mockTour({ id: '22222222-2222-4222-8222-222222222222', name: 'Morning ride' });

staticTest.use({
  mockAccount: {
    tours: [mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Alpine Loop' })],
  },
});

// The browser reports no progress of a request that a test answers.
const reportHalfWay = (page: Page) =>
  page.addInitScript(() => {
    window.XMLHttpRequest = class extends XMLHttpRequest {
      override send(body?: XMLHttpRequestBodyInit) {
        super.send(body);
        const halfWay = { lengthComputable: true, loaded: 1, total: 2 };
        this.upload.dispatchEvent(new ProgressEvent('progress', halfWay));
      }
    };
  });

staticTest('an upload keeps the keyboard and tells its progress', async ({ on, page }) => {
  const answer = gate();
  await acceptRide(page, { ride: RIDE, before: answer.opened });
  await reportHalfWay(page);
  const { upload } = on(page).modal;
  await page.goto('/');
  await on(page).main.do.openUpload();
  await upload.do.pickFile(RECORDING);

  await upload.locators.buttons.submit.press('Enter');
  await expect(upload.locators.progress).toHaveRole('progressbar');
  await expect(upload.locators.progress).toHaveAccessibleName(english['upload.title']);
  await expect(upload.locators.progress).toHaveAttribute('aria-valuenow', '50');
  await on(page).a11y.check('upload under way');
  await page.keyboard.press('Tab');
  await expect(upload.locators.buttons.close).toBeFocused();

  answer.open();
  await expect(on(page).detail.locators.name).toHaveText('Morning ride');
});

staticTest('a question is tied to its dialog', async ({ mockAccount, on, page }) => {
  mockAccount.tours.push(
    mockTour({ id: '22222222-2222-4222-8222-222222222222', name: 'Coastal Run' }),
  );
  const { confirm } = on(page).modal;
  const { buttons, rows } = on(page).list.locators;
  await page.goto('/');
  await expect(rows).toHaveCount(2);
  await on(page).list.do.enterSelectMode();
  await rows.first().click();
  await rows.last().click();

  await buttons.deleteSelected.click();

  await expect(confirm()).toHaveAccessibleDescription(/Alpine Loop/);
});

staticTest('so is the warning before the account goes', async ({ on, page }) => {
  const { profile } = on(page).modal;
  await page.goto('/');
  await on(page).main.do.openProfile();

  await profile.do.openDeleteAccount();

  await expect(profile.locators.deleteAccountModal.root).toHaveAccessibleDescription(
    english['confirm.deleteAccount'],
  );
});
