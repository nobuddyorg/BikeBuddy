import { readFile } from 'node:fs/promises';
import { english, message } from '../fixtures/collection-journeys';
import { northFrom } from '../fixtures/gpx-files';
import { RIDDEN_TRIP, RIDE_OUT, WRITTEN } from '../fixtures/look-back-journeys';
import { expect, fullstackTest } from './fullstack-test';
import { gpx, PHOTOS } from './seed';
import { devUserCollections, devUserTours, letPagesReadPhotos } from './store';
import { storedDay } from './trip-steps';

// What is left of rides that are over, made of what the API has stored: a trip looked back on and taken
// along, and a collection that fills itself. The screens' own rules are static specs.

const RIDES = [
  { name: 'Out over the hills', time: '2025-06-06T07:00:00Z', points: RIDE_OUT.heatmapData },
  { name: 'Round the lake', time: '2025-07-19T07:00:00Z', points: northFrom([47.5, 9.2], 30) },
];

fullstackTest(
  'the ride of a trip that is over is looked back on, and taken along',
  async ({ on, page, seed }) => {
    await letPagesReadPhotos();
    const [ride] = RIDES;
    await seed.trip({
      ...RIDDEN_TRIP,
      days: RIDDEN_TRIP.days.map((day) => ({ ...day, tourIds: [] })),
    });
    const { lookBack, modal, places, trip, tripRides, trips } = on(page);
    await page.goto('/');
    await places.do.start('upload');
    const recording = gpx(ride);
    await modal.upload.do.setName(ride.name);
    await modal.upload.do.pickFile({
      name: 'ride.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from(recording),
    });
    await modal.upload.do.submit();
    await expect(modal.upload()).toBeHidden();
    const [{ id: tourId }] = await devUserTours();
    await seed.photo({ tourId, path: PHOTOS.untagged });

    // With no ride it opens on its plan, which offers the one that fits.
    await page.reload();
    await trips.do.open(RIDDEN_TRIP.name);
    await tripRides.do.add(ride.name);
    await expect.poll(async () => (await storedDay(1)).tourIds).toEqual([tourId]);
    await trip.do.close();
    await trips.do.open(RIDDEN_TRIP.name);
    await expect(lookBack.day('Frankfurt – Hotel at the Gate')()).toBeVisible();
    await expect(lookBack.locators.figures).toContainText(/1 day/);
    await expect(lookBack.day('Frankfurt – Hotel at the Gate').written).toHaveText(WRITTEN);

    const file = await lookBack.do.takeZip();
    expect(file.suggestedFilename()).toBe('Vosges_in_June.zip');
    const zip = await readFile(await file.path());
    // Stored as they are: the recording is the one that was uploaded, and so is each name.
    expect(zip.includes('01_Out_over_the_hills.gpx')).toBe(true);
    expect(zip.includes('Photos/01_Out_over_the_hills_01.jpg')).toBe(true);
    expect(zip.includes(recording)).toBe(true);
  },
);

fullstackTest(
  'a collection by a rule takes in what fits, also after a reload',
  async ({ on, page, seed }) => {
    const [outId, lakeId] = [await seed.tour(RIDES[0]), await seed.tour(RIDES[1])];
    await seed.collection({ name: 'Summer', tourIds: [] });
    const { collection, collectionRule: rule, collections, map, places } = on(page);
    const { tours } = collection.locators;
    // On a phone a collection without rides has no map, but the one the rider saw counts.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await places.do.showMap();
    await expect(map()).toHaveAttribute('data-route-lines', '2');
    await collections.do.open('Summer');
    await rule.do.open();
    await rule.locators.region.selectOption('map');
    await rule.month(6).check();
    await rule.month(7).check();
    await expect(rule.locators.fitting).toHaveText(message('rule.fits.other', { count: 2 }));
    await rule.do.save();
    await expect(tours).toHaveText([/Out over the hills/, /Round the lake/]);
    await collection.do.openTourMenu('Round the lake');
    await collection.locators.tourMenu.remove.click();
    await expect
      .poll(devUserCollections)
      .toMatchObject([{ tourIds: [outId], rule: { months: [6, 7], leftOut: [lakeId] } }]);

    // Another device uploads a ride; it comes in once the collection is open.
    const newId = await seed.tour({
      ...RIDES[1],
      name: 'Lake again',
      time: '2026-06-01T07:00:00Z',
    });
    await page.reload();
    await expect(tours).toHaveText([/Out over the hills/, /Lake again/]);
    await expect(rule.locators.leftOut.count).toHaveText(message('rule.leftOut.one', { count: 1 }));
    await expect.poll(devUserCollections).toMatchObject([{ tourIds: [outId, newId] }]);

    await rule.do.open();
    await rule.do.end();
    await expect(on(page).main.locators.toasts).toContainText(english['rule.ended']);
    await expect.poll(async () => (await devUserCollections())[0].rule).toBeUndefined();
    await page.reload();
    await expect(tours).toHaveCount(2);
    await expect(collection.locators.rule).toBeHidden();
  },
);
