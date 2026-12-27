import { expect, staticTest } from '../fixtures/api-mocks';
import { ALPS, account } from '../fixtures/collection-journeys';
import { accountWith, openTrip } from '../fixtures/trip-journeys';
import { TWELVE_DAYS } from '../fixtures/trips';
const OUT = process.env.LOOK_OUT!;
staticTest.use({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark', locale: 'de-DE', deviceScaleFactor: 1, allowedConsoleErrors: { matching: [/./] } });
staticTest.describe('collection', () => {
  staticTest.use({ mockAccount: account() });
  staticTest('look', async ({ on, page }) => {
    const shot = (n: string) => page.screenshot({ path: `${OUT}/${n}.png` });
    await page.goto('/');
    await on(page).places.locators.buttons.collections.click();
    await page.waitForTimeout(600); await shot('a-cards');
    await page.locator('#btn-new').click(); await page.waitForTimeout(200); await shot('b-new'); await page.goBack();
    await page.getByText(ALPS.name).first().click();
    await page.waitForTimeout(1200); await shot('c-open');
    const grip = page.locator('#map-grip'); await grip.click(); await page.waitForTimeout(600); await shot('d-large');
    await grip.click(); await page.waitForTimeout(600); await shot('e-small'); await grip.click();
    await page.locator('#btn-collection-menu').click(); await page.waitForTimeout(200); await shot('f-menu');
    await page.locator('#btn-choose-cover').click(); await page.waitForTimeout(500); await shot('g-cover');
    await page.locator('#btn-close-highlights').click();
    await page.locator('#btn-take-along').click(); await page.waitForTimeout(400); await shot('h-share');
    await page.locator('#btn-take-picture').click(); await page.waitForTimeout(1200); await shot('i-picture');
    await page.locator('#btn-close-share').click();
    await page.locator('#btn-collection-menu').click(); await page.locator('#btn-edit-collection').click(); await page.waitForTimeout(300); await shot('j-edit');
    await page.keyboard.press('Escape');
    await page.locator('#btn-collection-menu').click(); await page.locator('#btn-delete-collection').click(); await page.waitForTimeout(300); await shot('k-confirm');
    await page.locator('#confirm-modal .btn-danger').click(); await page.waitForTimeout(400); await shot('l-toast');
    await page.locator('#btn-profile').click(); await page.waitForTimeout(400); await shot('m-you');
    await page.locator('#link-privacy-profile').click(); await page.waitForTimeout(600); await shot('n-privacy');
    await page.locator('#privacy-back').click(); await page.waitForTimeout(900); await shot('o-back');
  });
});
staticTest.describe('trip', () => {
  staticTest.use({ mockAccount: accountWith(TWELVE_DAYS) });
  staticTest('look', async ({ on, page }) => {
    const shot = (n: string) => page.screenshot({ path: `${OUT}/${n}.png` });
    await openTrip(page, { on, trip: TWELVE_DAYS });
    await page.waitForTimeout(900); await shot('p-trip');
    await page.locator('#btn-trip-menu').click(); await page.waitForTimeout(200); await shot('q-tripmenu'); await page.goBack();
    await on(page).tripDay(3).locators.menuButton.tap(); await page.waitForTimeout(200); await shot('r-daymenu'); await page.goBack();
    await page.waitForTimeout(200);
    await page.locator('#btn-trip-menu').click(); await page.locator('#btn-trip-defaults').click(); await page.waitForTimeout(300); await shot('s-defaults');
    await page.keyboard.press('Escape');
    await expect(page.locator('#trip-panel')).toBeVisible();
  });
});
