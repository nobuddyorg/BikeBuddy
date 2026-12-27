import { expect, mockPhoto, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import { acceptPhotos } from '../fixtures/photo-uploads';
import { messagesIn } from '../fixtures/planner-journeys';
import { RECORDING, acceptRide } from '../fixtures/ride-upload';

// An upload can be stored although its answer never arrives: the rider is told, and shown the tour.

const english = messagesIn('en');

const ALPINE = mockTour({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Alpine Loop',
  images: [1, 2].map((index) => mockPhoto({ id: `33333333-3333-4333-8333-00000000000${index}` })),
});
const RIDE = mockTour({ id: '22222222-2222-4222-8222-222222222222', name: 'Morning ride' });
const PLAN = mockPlan({ id: '44444444-4444-4444-8444-444444444444', name: 'Swabian Alb' });

staticTest.use({
  allowedConsoleErrors: { matching: [/net::ERR_(FAILED|CONNECTION_RESET)/] },
  mockAccount: { tours: [ALPINE], plans: [PLAN] },
});

staticTest('the list shows what a lost upload left there', async ({ on, page }) => {
  await acceptRide(page, { ride: RIDE, tours: [ALPINE], answerLost: true });
  const { upload } = on(page).modal;
  const { photos } = on(page).detail.locators;
  await page.goto('/');
  await on(page).list.row(ALPINE.name).do.click();
  await expect(photos.thumbnails).toHaveCount(2);
  await on(page).main.do.openUpload();
  await upload.do.pickFile(RECORDING);

  await upload.do.submit();

  await expect(upload.locators.error).toHaveText(english['errors.tourUploadNetwork']);
  await expect(on(page).list.row(RIDE.name)()).toBeVisible();
  await expect(on(page).main.locators.toasts).toHaveCount(0);
  // The tour that was open stays, with all that was loaded for it.
  await upload.do.close();
  await expect(on(page).detail.locators.name).toHaveText(ALPINE.name);
  await on(page).detail.do.openPhoto(1);
  await expect(on(page).modal.lightbox.locators.counter).toHaveText('2 of 2');
});

staticTest('without a connection the list stays as it was', async ({ on, page }) => {
  const { upload } = on(page).modal;
  await page.goto('/');
  await on(page).main.do.openUpload();
  await upload.do.pickFile(RECORDING);
  await page.route('**/api/v1/tours', (route) => route.abort());
  const listRequest = page.waitForEvent('requestfailed', {
    predicate: (request) => request.method() === 'GET' && request.url().endsWith('/api/v1/tours'),
  });

  await upload.do.submit();

  await listRequest;
  await expect(upload.locators.error).toHaveText(english['errors.tourUploadNetwork']);
  await expect(on(page).list.row(ALPINE.name)()).toBeVisible();
  await expect(on(page).list.locators.loadError).toBeHidden();
  // The dialog says it already; a toast would lie over its text or its button.
  await expect(on(page).main.locators.toasts).toHaveCount(0);
});

staticTest('a plan marked as ridden says so too', async ({ on, page, planApi }) => {
  const uploads = await acceptRide(page, { ride: RIDE, answerLost: true });
  await page.goto('/');
  await on(page).plans.do.open(PLAN.name);

  await on(page).planner.do.markAsRidden();

  await expect(on(page).planner.locators.save.error).toHaveText(
    english['errors.tourUploadNetwork'],
  );
  await on(page).planner.do.close();
  await on(page).tabs.do.showDone();
  await expect(on(page).list.row(RIDE.name)()).toBeVisible();
  expect(uploads).toHaveLength(1);
  expect(planApi.stored()).toEqual([PLAN]);
});

staticTest('each file of a batch says so in its row', async ({ on, page }) => {
  await acceptRide(page, { ride: RIDE, answerLost: true });
  const { upload } = on(page).modal;
  await page.goto('/');
  await on(page).main.do.openUpload();
  await upload.do.pickFiles([RECORDING, { ...RECORDING, name: 'way-home.gpx' }]);

  await upload.do.submit();

  await expect(upload.locators.batchRows.nth(1)).toContainText(english['errors.tourUploadNetwork']);
  await expect(on(page).list.row(RIDE.name)()).toBeVisible();
});

staticTest('a photo whose answer got lost is stored once', async ({ on, page }) => {
  const uploads = await acceptPhotos(page);
  uploads.loseNextAnswer();
  const { photos } = on(page).detail.locators;
  await page.goto('/');
  await on(page).list.row(ALPINE.name).do.click();
  await on(page).detail.do.addPhotos([
    { name: 'pass.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('pass') },
  ]);
  await expect(photos.errorTiles).toHaveCount(1);

  await on(page).detail.do.retryPhoto();

  await expect(photos.thumbnails).toHaveCount(3);
  expect(uploads.requests()).toBe(2);
  expect(uploads.storedFor(ALPINE)).toHaveLength(1);
});
