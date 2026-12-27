import { basename } from 'node:path';
import { readFileSync } from 'node:fs';
import { message } from '../fixtures/collection-journeys';
import { createNetwork, type Network } from '../fixtures/network';
import { RIDE_THAT_FITS } from '../fixtures/road-rides';
import { WEEKEND } from '../fixtures/trips';
import { createForecastApi } from '../fixtures/weather-api';
import { mockForecast } from '../fixtures/weather-test';
import { expect, fullstackTest } from './fullstack-test';
import { PHOTOS } from './seed';
import { devUserBlobNames, devUserTours } from './store';
import { changeOnAnotherDevice, openStoredTrip, storedDay, storedTrip } from './trip-steps';

// The second day of the trip and the evening after it, with the store: what each screen does without a
// network is in the static specs. The clock stands on that day.

const TODAY = '2090-06-03';
const [, SECOND] = WEEKEND.days;
const [HAUT_BARR, SAINTE_ODILE] = SECOND.stops;

const roadTest = fullstackTest.extend<{ network: Network; onThatDay: void }>({
  timezoneId: 'Europe/Paris',
  // What fails without a network, a browser reports by itself.
  allowedConsoleErrors: {
    matching: [/net::ERR_/, /TypeError: Failed to fetch/, /status of 409 .*\/collections\//],
  },
  network: async ({ page }, use) => {
    await use(createNetwork(page));
  },
  onThatDay: [
    async ({ page }, use) => {
      await page.clock.setFixedTime(`${TODAY}T08:00:00+02:00`);
      await mockForecast(page, createForecastApi({ today: TODAY }));
      await use();
    },
    { auto: true },
  ],
});

roadTest('a ticked stop is stored, and ticked after a reload', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { today } = on(page);
  await expect(today.locators.next.name).toHaveText(HAUT_BARR.name);
  await today.stop(HAUT_BARR.name).tick.check();
  await expect(today.locators.next.name).toHaveText(SAINTE_ODILE.name);
  await expect.poll(async () => (await storedDay(2)).done).toEqual([HAUT_BARR.id]);

  await page.reload();
  await expect(today.stop(HAUT_BARR.name).tick).toBeChecked();
  await expect(today.locators.next.name).toHaveText(SAINTE_ODILE.name);
});

roadTest(
  'what was changed without a network is saved with it, beside the changes of another device',
  async ({ network, on, page, request, seed }) => {
    await openStoredTrip(page, { on, seed, trip: WEEKEND });
    const { roadNote, today, trip } = on(page);
    await network.cut();
    await today.stop(HAUT_BARR.name).tick.check();
    await today.stop(SAINTE_ODILE.name).skip.click();
    await roadNote.do.openNote();
    await roadNote.do.save('Cake at the pass');
    await expect(trip.locators.saveStatus).toHaveText(
      message('offline.waiting.other', { count: 3 }),
    );
    await changeOnAnotherDevice(request, () => ({ description: 'From home' }));
    expect(await storedDay(2)).toEqual(expect.not.objectContaining({ done: expect.anything() }));

    await network.restore();
    await expect
      .poll(() => storedDay(2))
      .toMatchObject({
        done: [HAUT_BARR.id],
        skippedStops: [SAINTE_ODILE.id],
        note: 'Cake at the pass',
      });
    expect(await storedTrip()).toMatchObject({ description: 'From home' });
    await expect(trip.locators.description).toHaveText('From home');
  },
);

roadTest(
  'a ride goes to its day, and the photos that waited for it into the ride',
  async ({ on, page, seed }) => {
    const rideId = await seed.tour({
      name: RIDE_THAT_FITS.name,
      time: RIDE_THAT_FITS.createdAt,
      points: RIDE_THAT_FITS.heatmapData,
    });
    await openStoredTrip(page, { on, seed, trip: WEEKEND });
    const { roadNote, today, tripDay, tripRides } = on(page);
    const paths = [PHOTOS.untagged, PHOTOS.at48_1_11_5];
    await roadNote.do.choosePhotos(
      paths.map((path) => ({
        name: basename(path),
        mimeType: 'image/jpeg',
        buffer: readFileSync(path),
      })),
    );
    await expect(roadNote.waiting()).toContainText(
      message('waiting.count.other', { count: 2, number: 2 }),
    );

    await tripRides.do.add(RIDE_THAT_FITS.name);
    await expect.poll(async () => (await storedDay(2)).tourIds).toEqual([rideId]);
    await roadNote.locators.add.click();
    await expect(roadNote.locators.section).toBeHidden();
    const [{ images = [] }] = await devUserTours();
    expect(images).toHaveLength(2);
    const blobs = await devUserBlobNames();
    for (const { id } of images) {
      expect(blobs.filter((name) => name.includes(id)).length).toBeGreaterThan(0);
    }

    await today.do.showPlan();
    await expect(tripDay(2).locators.head).toContainText('ridden');
  },
);

roadTest('a day is marked as ridden, and its line is a tour', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { today, trip, tripDay } = on(page);
  await today.do.showPlan();
  await tripDay(1).do.choose('mark');
  await trip.do.choose(message('planner.markDone'));
  await expect(tripDay(1).locators.head).toContainText('ridden');
  const [tour] = await devUserTours();
  expect(tour.createdAt).toBe('2090-06-02T12:00:00.000Z');
  await expect.poll(async () => (await storedDay(1)).tourIds).toEqual([tour.id]);
});
