// Uploading a ride on staticTest: a recording to pick, and an API that stores it.
import type { Page } from '@playwright/test';
import { json } from './api-mocks';
import { listItem, mapEntry, tourDetail, type MockTour } from './api-responses';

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

/** Stores the uploads as these rides, one after the other, in the array of the account's `tours`. */
export async function acceptRides(
  page: Page,
  { rides, tours }: { rides: MockTour[]; tours: MockTour[] },
) {
  const waiting = [...rides];
  await page.route('**/api/v1/tours', (route) => {
    if (route.request().method() !== 'POST') return json(route, { body: tours.map(listItem) });
    const uploaded = waiting.splice(0, 1);
    tours.push(...uploaded);
    return json(route, { status: 201, body: uploaded.map(listItem)[0] });
  });
  await page.route('**/api/v1/map', (route) => json(route, { body: tours.map(mapEntry) }));
  for (const ride of rides) {
    await page.route(`**/api/v1/tours/${ride.id}`, (route) =>
      json(route, { body: tourDetail(ride) }),
    );
  }
}
