import { expect, json, mockPhoto, mockTour, staticTest } from '../fixtures/api-mocks';
import { tourDetail } from '../fixtures/api-responses';

// A photo's signed URL expires while the tour stays open; a retry fetches fresh ones.

const PHOTO = mockPhoto({ id: '33333333-3333-4333-8333-333333333333' });
const TOUR = mockTour({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Alpine Loop',
  images: [PHOTO],
});
const EXPIRED_URL = '/expired/photo.jpg';

staticTest.use({
  mockAccount: { tours: [TOUR] },
  allowedConsoleErrors: { matching: [/status of 403/] },
});

staticTest('retrying an expired photo shows it again', async ({ on, page }) => {
  const photosPerAnswer = [[{ ...PHOTO, url: EXPIRED_URL, thumbUrl: EXPIRED_URL }], [PHOTO]];
  await page.route(`**${EXPIRED_URL}`, (route) => route.fulfill({ status: 403 }));
  await page.route(`**/api/v1/tours/${TOUR.id}`, (route) =>
    json(route, { body: tourDetail({ ...TOUR, images: photosPerAnswer.shift() ?? [] }) }),
  );
  const { errorTiles, thumbnails } = on(page).detail.locators.photos;
  await page.goto('/');
  await on(page).list.row('Alpine Loop').do.click();
  await expect(errorTiles).toHaveCount(1);
  await expect(thumbnails).toHaveCount(0);

  await on(page).detail.do.retryPhoto();

  await expect(thumbnails).toHaveCount(1);
  await expect(errorTiles).toHaveCount(0);
});
