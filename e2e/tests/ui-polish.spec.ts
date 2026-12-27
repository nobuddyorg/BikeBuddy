import { expect, mockTour, staticTest } from '../fixtures/api-mocks';

// The small items of #783 that change behaviour.

const ALPS = mockTour({
  id: '12121212-1212-4121-8121-121212121212',
  name: 'Alps crossing',
  heatmapData: [
    [47.4, 11.0],
    [47.45, 11.05],
  ],
});
const COAST = mockTour({
  id: '34343434-3434-4343-8343-343434343434',
  name: 'Coast loop',
  heatmapData: [
    [53.5, 8.0],
    [53.55, 8.05],
  ],
});
const LAKE = mockTour({
  id: '56565656-5656-4565-8565-565656565656',
  name: 'Lake loop',
  heatmapData: [
    [47.41, 11.01],
    [47.44, 11.04],
  ],
});

staticTest.use({ mockAccount: { tours: [ALPS, COAST, LAKE] } });

staticTest('the all-tours button says what it does in each state', async ({ on, page }) => {
  await page.goto('/');
  await expect(on(page).list.locators.buttons.showAll).toHaveText('Fit all tours');

  await on(page).list.row('Alps crossing').do.click();
  await expect(on(page).list.locators.buttons.showAll).toHaveText('Back to all tours');
});

staticTest('deleting a tour leaves the camera where the rider put it', async ({ on, page }) => {
  await page.goto('/');
  await on(page).list.row('Alps crossing').do.click();
  await expect(on(page).map()).not.toHaveAttribute('data-zooming');
  await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
  const zoom = await on(page).map().getAttribute('data-zoom');

  await on(page).detail.do.deleteTour();
  await expect(on(page).map()).toHaveAttribute('data-route-lines', '2');

  await expect(on(page).map()).toHaveAttribute('data-zoom', zoom ?? '');
});

staticTest('Save name is offered only for a changed, non-blank name', async ({ on, page }) => {
  await page.goto('/');
  await on(page).main.do.openProfile();
  const save = on(page).modal.profile.locators.buttons.saveName;
  await expect(save).toBeDisabled();

  await on(page).modal.profile.do.setName('New Name');
  await expect(save).toBeEnabled();
  await on(page).modal.profile.do.setName('   ');
  await expect(save).toBeDisabled();
  await on(page).modal.profile.do.setName('Local Dev');
  await expect(save).toBeDisabled();
});

staticTest('the line style can be reset to its default', async ({ on, page }) => {
  await page.goto('/');
  const { lineStyle } = on(page).map.locators;
  await lineStyle.button.click();
  const defaultWidth = await lineStyle.width.inputValue();

  await lineStyle.width.fill('12');
  await expect(lineStyle.width).toHaveValue('12');
  await lineStyle.reset.click();

  await expect(lineStyle.width).toHaveValue(defaultWidth);
  await page.reload();
  await lineStyle.button.click();
  await expect(lineStyle.width).toHaveValue(defaultWidth);
});

staticTest('a wider line repaints the routes on the map', async ({ on, page }) => {
  await page.goto('/');
  await on(page).list.row('Alps crossing').do.click();
  await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
  await on(page).map.do.settle();
  const { lineStyle } = on(page).map.locators;
  await lineStyle.button.click();
  const paintedBefore = await on(page).map.do.paintedPixels();
  expect(paintedBefore).toBeGreaterThan(0);

  await lineStyle.width.fill('12');

  await expect.poll(() => on(page).map.do.paintedPixels()).toBeGreaterThan(2 * paintedBefore);
});

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: { width: 390, height: 844 } });

  staticTest(
    'help leads with the phone’s own gestures, one answer at a time',
    async ({ on, page }) => {
      await page.goto('/');
      await on(page).main.do.openHelp();

      const { answer, questions } = on(page).modal.help.locators;
      await expect(questions.first()).toHaveText('On mobile');

      await questions.first().click();
      await expect(answer).toContainText('swipe it right');
      await questions.nth(1).click();
      await expect(answer).toContainText('Upload GPX');
      await on(page).a11y.check('the help with an answer open');
    },
  );
});
