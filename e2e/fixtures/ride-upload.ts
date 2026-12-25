// Uploading a ride on staticTest: a recording to pick, and an API that stores it.
import type { Page } from '@playwright/test';
import { json } from './api-mocks';
import { listItem, tourDetail, type MockTour } from './api-responses';

export const RECORDING = {
  name: 'ride.gpx',
  mimeType: 'application/gpx+xml',
  buffer: Buffer.from('<?xml version="1.0"?><gpx></gpx>'),
};

interface RideUpload {
  ride: MockTour;
  before?: Promise<void>;
  /** What the account holds already. */
  tours?: MockTour[];
  /** Ends every upload that is stored with a dropped connection. */
  answerLost?: boolean;
}

/** Stores whatever is uploaded as `ride`, once `before` is over; returns the uploads, as sent. */
export async function acceptRide(
  page: Page,
  { ride, before = Promise.resolve(), tours = [], answerLost = false }: RideUpload,
) {
  const uploads: string[] = [];
  await page.route('**/api/v1/tours', async (route) => {
    const request = route.request();
    if (request.method() === 'POST') {
      uploads.push(request.postData() ?? '');
      await before;
      return answerLost ? route.abort() : json(route, { status: 201, body: listItem(ride) });
    }
    const stored = uploads.length > 0 ? [...tours, ride] : tours;
    return json(route, { body: stored.map(listItem) });
  });
  await page.route(`**/api/v1/tours/${ride.id}`, (route) =>
    json(route, { body: tourDetail(ride) }),
  );
  return uploads;
}
