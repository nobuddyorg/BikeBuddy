import { readFileSync } from 'node:fs';
import { AFTER_UNDO_WINDOW, expect, fullstackTest } from './fullstack-test';
import { PHOTOS } from './seed';
import { DEV_USER_ID, devUserBlobNames, devUserTours, devUserTracks } from './store';

const GPX = `<?xml version="1.0"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>CI E2E Tour</name><time>2026-06-01T10:00:00Z</time></metadata>
  <trk><trkseg>
    <trkpt lat="48.1351" lon="11.5820"/>
    <trkpt lat="48.1361" lon="11.5830"/>
    <trkpt lat="48.1371" lon="11.5840"/>
  </trkseg></trk>
</gpx>`;

fullstackTest('tour lifecycle: upload → list → detail → photo → delete', async ({ on, page }) => {
  await page.goto('/');
  await expect(on(page).main.locators.userMenu).toBeVisible(); // real /api/v1/me login

  const tourName = 'CI E2E Tour';
  await on(page).main.do.uploadGpx({ name: tourName, gpx: GPX });
  await expect(on(page).detail.locators.name).toHaveText(tourName);

  await on(page).detail.do.addPhotos(PHOTOS.untagged);
  await expect(on(page).detail.locators.photos.thumbnails).toHaveCount(1);

  const [tour] = await devUserTours();
  // The points live in the tour's track item, not in the tour (#615).
  expect(tour).not.toHaveProperty('heatmapData');
  expect((await devUserTracks()).map((track) => [track.id, track.heatmapData.length])).toEqual([
    [tour.id, 3],
  ]);
  const blobs = await devUserBlobNames();
  expect(blobs).toContain(`gpx-files/${DEV_USER_ID}/${tour.id}.gpx`);
  // The photo and its thumbnail.
  expect(
    blobs.filter((name) => name.startsWith(`tour-images/${DEV_USER_ID}/${tour.id}/`)),
  ).toHaveLength(2);

  await on(page).detail.do.deleteTour();
  await expect(on(page).list.row(tourName)()).toHaveCount(0);

  await expect.poll(devUserTours, AFTER_UNDO_WINDOW).toEqual([]);
  await expect.poll(devUserTracks, AFTER_UNDO_WINDOW).toEqual([]);
  await expect.poll(devUserBlobNames, AFTER_UNDO_WINDOW).toEqual([]);
});

fullstackTest(
  'Undo keeps a deleted tour: no delete request, still stored',
  async ({ on, page }) => {
    // A fake clock, so the test runs past the Undo window without waiting it out.
    await page.clock.install();
    await page.goto('/');
    await expect(on(page).main.locators.userMenu).toBeVisible();
    const tourName = 'CI E2E Undo Tour';
    await on(page).main.do.uploadGpx({ name: tourName, gpx: GPX });
    const deleteRequests: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'DELETE') deleteRequests.push(request.url());
    });

    await on(page).detail.do.deleteTour();
    await expect(on(page).list.row(tourName)()).toHaveCount(0);
    await on(page).main.do.undo();
    await expect(on(page).list.row(tourName)()).toHaveCount(1);
    await page.clock.runFor(10_000);
    // A reload lists what the API holds, so a delete fired by the timer would have gone out first.
    await page.reload();

    await expect(on(page).list.row(tourName)()).toHaveCount(1);
    expect(deleteRequests).toEqual([]);
    expect((await devUserTours()).map((tour) => tour.name)).toEqual([tourName]);
  },
);

fullstackTest(
  'a list reloaded within the Undo window leaves the deleted tour out',
  async ({ on, page }) => {
    await page.clock.install();
    await page.goto('/');
    await expect(on(page).main.locators.userMenu).toBeVisible();
    await on(page).main.do.uploadGpx({ name: 'CI E2E Deleted', gpx: GPX });
    await on(page).detail.do.deleteTour();
    await expect(on(page).list.row('CI E2E Deleted')()).toHaveCount(0);

    // Uploading reloads the list while the server still holds the deleted tour (#559).
    await on(page).main.do.uploadGpx({ name: 'CI E2E Kept', gpx: GPX });

    await expect(on(page).list.row('CI E2E Kept')()).toHaveCount(1);
    await expect(on(page).list.row('CI E2E Deleted')()).toHaveCount(0);
    await page.clock.runFor(10_000);
    await expect
      .poll(async () => (await devUserTours()).map((tour) => tour.name))
      .toEqual(['CI E2E Kept']);
  },
);

// Both travel as form fields of the upload (#579) and are stored as typed (#574).
fullstackTest(
  'an upload keeps the typed name and description, markup and all',
  async ({ on, page }) => {
    await page.goto('/');
    await expect(on(page).main.locators.userMenu).toBeVisible();
    const name = 'Pass <b>& back</b>';
    const description = 'Steep, "really" <i>steep</i>';

    await on(page).main.locators.buttons.upload.click();
    await on(page).modal.upload.do.setName(name);
    await on(page).modal.upload.do.setDescription(description);
    await on(page).modal.upload.do.pickFile({
      name: 'ride.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from(GPX),
    });
    await on(page).modal.upload.do.submit();

    await expect(on(page).detail.locators.name).toHaveText(name);
    await expect(on(page).detail.locators.description).toHaveText(description);
    expect(await devUserTours()).toEqual([expect.objectContaining({ name, description })]);
  },
);

fullstackTest.describe('a GPX file without track points', () => {
  // The refused upload's 400 is the expected answer, which the browser logs as a console error.
  fullstackTest.use({
    allowedConsoleErrors: { matching: [/status of 400 .*\/api\/v1\/tours/] },
  });

  fullstackTest('is refused, storing nothing', async ({ on, page }) => {
    await page.goto('/');
    await expect(on(page).main.locators.userMenu).toBeVisible();

    await on(page).main.locators.buttons.upload.click();
    await on(page).modal.upload.do.setName('Waypoints only');
    await on(page).modal.upload.do.pickFile({
      name: 'waypoints.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from('<?xml version="1.0"?><gpx version="1.1"><wpt lat="48" lon="11"/></gpx>'),
    });
    await on(page).modal.upload.do.submit();

    await expect(on(page).modal.upload.locators.error).toHaveText(
      'This GPX file contains no track or route points.',
    );
    expect(await devUserTours()).toEqual([]);
    expect(await devUserBlobNames()).toEqual([]);
  });
});

// Several files at once: one stored tour per file, and the API's refusal stays on its own row (#782).
fullstackTest.describe('a batch upload', () => {
  fullstackTest.use({
    allowedConsoleErrors: { matching: [/status of 400 .*\/api\/v1\/tours/] },
  });

  fullstackTest(
    'stores a tour per GPX file and reports the one the API refused',
    async ({ on, page }) => {
      await page.goto('/');
      await expect(on(page).main.locators.userMenu).toBeVisible();
      const gpxFile = (name: string, content: string) => ({
        name,
        mimeType: 'application/gpx+xml',
        buffer: Buffer.from(content),
      });

      await on(page).main.locators.buttons.upload.click();
      await on(page).modal.upload.do.pickFiles([
        gpxFile('Lake.gpx', GPX),
        gpxFile(
          'Waypoints.gpx',
          '<?xml version="1.0"?><gpx version="1.1"><wpt lat="48" lon="11"/></gpx>',
        ),
        gpxFile('Hill.gpx', GPX),
      ]);
      await on(page).modal.upload.do.submit();

      const rows = on(page).modal.upload.locators.batchRows;
      await expect(rows.nth(0)).toContainText('Uploaded');
      await expect(rows.nth(1)).toContainText('no track or route points');
      await expect(rows.nth(2)).toContainText('Uploaded');
      await expect(on(page).main.locators.toasts.last()).toHaveText(
        '2 tours uploaded, 1 not uploaded.',
      );
      await expect(on(page).list.row('Hill').locators.content).toBeVisible();
      const stored = (await devUserTours()).map((tour) => tour.name).sort();
      expect(stored).toEqual(['Hill', 'Lake']);
    },
  );
});

fullstackTest('download GPX from the detail panel', async ({ on, page }) => {
  await page.goto('/');
  await expect(on(page).main.locators.userMenu).toBeVisible();

  const tourName = `CI E2E GPX Download ${Date.now()}`;
  await on(page).main.do.uploadGpx({ name: tourName, gpx: GPX });
  await expect(on(page).detail.locators.name).toHaveText(tourName);

  const downloadPromise = page.waitForEvent('download');
  await on(page).detail.do.downloadGpx();
  const download = await downloadPromise;
  // Named by the signed URL's Content-Disposition (GetTour's gpxDownloadDisposition).
  expect(download.suggestedFilename()).toBe(`${tourName.replace(/[^a-z0-9-_]+/gi, '_')}.gpx`);
});

fullstackTest('multi-image upload: per-file success and error handling', async ({ on, page }) => {
  await page.goto('/');
  await expect(on(page).main.locators.userMenu).toBeVisible();

  const tourName = `CI E2E Multi ${Date.now()}`;
  await on(page).main.do.uploadGpx({ name: tourName, gpx: GPX });
  await expect(on(page).detail.locators.name).toHaveText(tourName);

  // setInputFiles takes no mixed array, so the valid photos are payloads too.
  await on(page).detail.do.addPhotos([
    { name: 'photo1.jpg', mimeType: 'image/jpeg', buffer: readFileSync(PHOTOS.untagged) },
    { name: 'photo2.jpg', mimeType: 'image/jpeg', buffer: readFileSync(PHOTOS.untagged) },
    { name: 'not-a-photo.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') },
  ]);

  // The invalid file never hits the network, so its tile has no retry.
  await expect(on(page).detail.locators.photos.errorTiles).toHaveCount(1);
  await expect(on(page).detail.locators.photos.retryButtons).toHaveCount(0);

  await expect(on(page).detail.locators.photos.thumbnails).toHaveCount(2);
  await expect(on(page).detail.locators.photos.pendingTiles).toHaveCount(0);

  await on(page).detail.do.dismissPhotoError();
  await expect(on(page).detail.locators.photos.errorTiles).toHaveCount(0);
});
