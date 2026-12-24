import { expect, json, mockTour, staticTest } from '../fixtures/api-mocks';
import { messagesIn } from '../fixtures/planner-journeys';

const REASON = messagesIn('en')['errors.imageUnreadable'];

staticTest.use({
  mockAccount: {
    tours: [mockTour({ id: '11111111-1111-4111-8111-111111111111', name: 'Alpine Loop' })],
  },
  allowedConsoleErrors: { matching: [/status of 400 .*\/images/] },
});

// Sending a damaged photo again changes nothing, so its tile offers no retry.
staticTest('a photo the API cannot read says so and offers no retry', async ({ on, page }) => {
  await page.route('**/api/v1/tours/*/images', (route) =>
    json(route, { status: 400, body: { error: 'errors.imageUnreadable' } }),
  );
  await page.goto('/');
  await on(page).list.row('Alpine Loop').do.click();
  const { photos } = on(page).detail.locators;

  await on(page).detail.do.addPhotos([
    { name: 'damaged.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('damaged') },
  ]);

  await expect(photos.errorTiles).toContainText([REASON]);
  await expect(photos.retryButtons).toHaveCount(0);
  await on(page).detail.do.dismissPhotoError();
  await expect(photos.errorTiles).toHaveCount(0);
});
