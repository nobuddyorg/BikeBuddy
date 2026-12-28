import { expect, json, mockPhoto, mockTour, staticTest } from '../fixtures/api-mocks';
import { gate, messagesIn } from '../fixtures/planner-journeys';

const english = messagesIn('en');
const REASON = english['errors.imageUnreadable'];
const photo = (name: string) => ({ name, mimeType: 'image/jpeg', buffer: Buffer.from(name) });

staticTest.use({
  mockAccount: {
    tours: [
      mockTour({
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Alpine Loop',
        images: [mockPhoto({ id: '33333333-3333-4333-8333-333333333333' })],
      }),
      mockTour({ id: '22222222-2222-4222-8222-222222222222', name: 'Coastal Run' }),
    ],
  },
  allowedConsoleErrors: { matching: [/status of (400|500) .*\/images/] },
});

// Sending a damaged photo again changes nothing, so its tile offers no retry.
staticTest('a photo the API cannot read says so and offers no retry', async ({ on, page }) => {
  await page.route('**/api/v1/tours/*/images?*', (route) =>
    json(route, { status: 400, body: { error: 'errors.imageUnreadable' } }),
  );
  await page.goto('/');
  await on(page).list.row('Alpine Loop').do.click();
  const { photos } = on(page).detail.locators;

  await on(page).detail.do.addPhotos([photo('damaged.jpg')]);

  await expect(photos.errorTiles.getByRole('alert')).toHaveText(REASON);
  await expect(photos.retryButtons).toHaveCount(0);
  await on(page).detail.do.dismissPhotoError();
  await expect(photos.errorTiles).toHaveCount(0);
});

staticTest.describe('photos on their way', () => {
  const answers = { open: () => {} };

  // The second of them is refused.
  staticTest.beforeEach(async ({ on, page }) => {
    const { open, opened } = gate();
    answers.open = open;
    let count = 0;
    await page.route('**/api/v1/tours/*/images?*', async (route) => {
      count += 1;
      const isRefused = count === 2;
      const id = new URL(route.request().url()).searchParams.get('imageId') ?? '';
      await opened;
      return isRefused
        ? json(route, { status: 500, body: {} })
        : json(route, { status: 201, body: mockPhoto({ id }) });
    });
    await page.goto('/');
    await on(page).list.row('Alpine Loop').do.click();
    // One after the other: sent together, either can arrive first.
    const first = page.waitForRequest(/\/images\?/);
    await on(page).detail.do.addPhotos([photo('pass.jpg')]);
    await first;
    await on(page).detail.do.addPhotos([photo('lake.jpg')]);
    await expect(on(page).detail.locators.photos.pendingTiles).toHaveCount(2);
  });

  staticTest('are still there when the tour is opened again', async ({ on, page }) => {
    const { detail, list, main } = on(page);
    const { errorTiles, pendingTiles, thumbnails } = detail.locators.photos;
    await detail.do.close();
    await list.row('Coastal Run').do.click();
    await expect(pendingTiles).toHaveCount(0);
    await list.row('Alpine Loop').do.click();
    await expect(pendingTiles).toHaveCount(2);
    // Undo draws the photos anew.
    await detail.do.deletePhoto(0);
    await main.do.undo();
    await expect(thumbnails).toHaveCount(1);
    await expect(pendingTiles).toHaveCount(2);

    answers.open();

    await expect(thumbnails).toHaveCount(2);
    await expect(errorTiles).toHaveCount(1);
    await expect(main.locators.alerts).toHaveCount(0);
    await detail.do.retryPhoto();
    await expect(thumbnails).toHaveCount(3);
    await detail.do.close();
    await list.row('Alpine Loop').do.click();
    await expect(thumbnails).toHaveCount(3);
    await expect(errorTiles).toHaveCount(0);
  });

  staticTest('say so when they fail behind another tour', async ({ on, page }) => {
    const { detail, list, main } = on(page);
    const { errorTiles, thumbnails } = detail.locators.photos;
    await list.row('Coastal Run').do.click();
    answers.open();

    await expect(main.locators.alerts).toHaveText(`lake.jpg: ${english['errors.uploadFailed']}`);
    await expect(errorTiles).toHaveCount(0);
    await list.row('Alpine Loop').do.click();
    await expect(thumbnails).toHaveCount(2);
    await expect(errorTiles).toHaveCount(1);
    await detail.do.dismissPhotoError();
    await list.row('Coastal Run').do.click();
    await list.row('Alpine Loop').do.click();
    await expect(thumbnails).toHaveCount(2);
    await expect(errorTiles).toHaveCount(0);
  });
});
