import { readFileSync } from 'node:fs';
import type { Route } from '@playwright/test';
import { expect } from '../fixtures/api-mocks';
import { message } from '../fixtures/collection-journeys';
import type { CollectionApi } from '../fixtures/collection-api';
import { acceptPhotos } from '../fixtures/photo-uploads';
import { RIDE_THAT_FITS } from '../fixtures/road-rides';
import { roadTest } from '../fixtures/road-test';
import { openTrip, saveTripElsewhere, storedTrip } from '../fixtures/trip-journeys';
import { TWELVE_DAYS, WEEKEND } from '../fixtures/trips';

/** Runs at the same time. */
const LONG_TRIP = { ...TWELVE_DAYS, startDate: '2090-06-03' };

roadTest.use({
  mockAccount: { tours: [RIDE_THAT_FITS], trips: [WEEKEND, LONG_TRIP] },
  // What fails without a network, a browser reports by itself.
  allowedConsoleErrors: {
    matching: [
      /net::ERR_/,
      /TypeError: Failed to fetch/,
      /status of 400 .*\/images/,
      /status of 404/,
    ],
  },
});

const [, secondDay] = WEEKEND.days;
const WITH_POSITION = readFileSync('fixtures/photo-gps-48.1-11.5.jpg');
const picture = (name: string, buffer = WITH_POSITION) => ({
  name,
  mimeType: 'image/jpeg',
  buffer,
});
const pictures = (count: number) =>
  Array.from({ length: count }, (_, index) => picture(`photo-${index}.jpg`));

/** At home: the ride of day 2 is there. */
const addRideOfSecondDay = (collectionApi: CollectionApi) =>
  saveTripElsewhere(collectionApi, {
    trip: WEEKEND,
    change: {
      days: storedTrip(collectionApi, WEEKEND).days.map((day) =>
        day.id === secondDay.id ? { ...day, tourIds: [RIDE_THAT_FITS.id] } : day,
      ),
    },
  });

roadTest(
  'a note is in the text of its day, once, also without a network',
  async ({ collectionApi, network, on, page }) => {
    const { do: act, locators } = on(page).roadNote;
    const storedNote = () => storedTrip(collectionApi, WEEKEND).days[1].note;
    await openTrip(page, { on, trip: WEEKEND });

    await act.openNote();
    await expect(locators.title).toHaveText(message('note.title', { number: 2 }));
    await expect(locators.text).toBeFocused();
    await on(page).a11y.check('quick note');
    await act.save('   ');
    await expect(on(page).roadNote()).toBeVisible();
    await act.save('Cake at the pass ');
    await expect(on(page).roadNote()).toBeHidden();
    await expect.poll(storedNote).toBe('Cake at the pass');

    await network.cut();
    await act.openNote();
    await locators.text.fill('Gravel after');
    // Hit by mistake with a glove.
    await locators.closeButton.click();
    await act.openNote();
    await expect(locators.text).toHaveValue('Gravel after');
    await act.save('Gravel after the bridge');
    await expect(on(page).main.locators.toasts).toContainText([message('trip.did.note')]);
    expect(storedNote()).toBe('Cake at the pass');
    await network.restore();
    await expect.poll(storedNote).toBe('Cake at the pass\nGravel after the bridge');
  },
);

roadTest('a note that is too long stays to be made shorter', async ({ on, page }) => {
  const { do: act, locators } = on(page).roadNote;
  await openTrip(page, { on, trip: WEEKEND });
  await act.openNote();
  await act.save('a'.repeat(1500));
  await expect(on(page).roadNote()).toBeHidden();
  await act.openNote();
  await act.save('b'.repeat(600));
  await expect(on(page).main.locators.alerts).toHaveText(message('trip.refused.noteTooLong'));
  await expect(locators.text).toHaveValue('b'.repeat(600));
});

roadTest(
  'photos wait on this device until the ride of their day is there',
  async ({ collectionApi, network, on, page }) => {
    const uploads = await acceptPhotos(page);
    const { do: act, locators } = on(page).roadNote;
    const { toasts } = on(page).main.locators;
    await openTrip(page, { on, trip: WEEKEND });
    await expect(locators.section).toBeHidden();
    // From the second visit on, the page has all its files on this device.
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
    await openTrip(page, { on, trip: WEEKEND });

    await network.cut();
    await act.choosePhotos([picture('fountain.jpg'), picture('pass.jpg')]);
    const waiting = message('waiting.count.other', { count: 2, number: 2 });
    await expect(toasts).toContainText([`${waiting} ${message('waiting.hint')}`]);
    await expect(locators.section).toContainText(waiting);
    await expect(locators.section).toContainText(message('waiting.hint'));
    await expect(locators.add).toBeHidden();
    await on(page).a11y.check('photos that wait');
    await act.choosePhotos([picture('castle.jpg')]);
    await expect(locators.rows).toContainText(['3 photos']);
    await network.restore();

    addRideOfSecondDay(collectionApi);
    await openTrip(page, { on, trip: WEEKEND });
    await expect(locators.add).toHaveText(message('waiting.add.other', { count: 3, number: 2 }));
    expect(uploads.requests()).toBe(0);
  },
);

roadTest(
  'photos that waited get to the ride of their day once, whatever the network does',
  async ({ collectionApi, on, page }) => {
    const uploads = await acceptPhotos(page);
    const { do: act, locators } = on(page).roadNote;
    addRideOfSecondDay(collectionApi);
    await openTrip(page, { on, trip: WEEKEND });
    await act.choosePhotos(['fountain.jpg', 'pass.jpg', 'castle.jpg'].map((name) => picture(name)));
    await expect(locators.add).toBeVisible();
    expect(uploads.requests()).toBe(0);

    // The first photo arrives, but nobody hears of it.
    uploads.loseNextAnswer();
    await locators.add.click();
    await expect(on(page).main.locators.alerts).toHaveText(message('errors.uploadNetwork'));
    expect(uploads.storedFor(RIDE_THAT_FITS)).toHaveLength(1);
    await expect(locators.rows).toContainText(['3 photos']);

    // The page is closed: the next one goes on by itself with what was asked for.
    await openTrip(page, { on, trip: WEEKEND });
    await expect(on(page).main.locators.toasts).toContainText([
      message('waiting.added.other', { count: 3 }),
    ]);
    await expect(locators.section).toBeHidden();
    const stored = uploads.storedFor(RIDE_THAT_FITS);
    expect(stored).toHaveLength(3);
    expect(uploads.requests()).toBe(4);
    // With the position and time in it, as the API reads them from any other upload.
    for (const body of stored) expect(body.includes(WITH_POSITION)).toBe(true);
    await openTrip(page, { on, trip: WEEKEND });
    await expect(locators.section).toBeHidden();
    expect(uploads.requests()).toBe(4);
  },
);

roadTest(
  'a break in the middle ends when the network is back',
  async ({ collectionApi, network, on, page }) => {
    const uploads = await acceptPhotos(page);
    const { do: act, locators } = on(page).roadNote;
    addRideOfSecondDay(collectionApi);
    await openTrip(page, { on, trip: WEEKEND });
    await act.choosePhotos(pictures(2));
    await expect(locators.add).toBeVisible();
    const goneMeanwhile = async (route: Route) => {
      await network.cut();
      await route.abort('internetdisconnected');
    };
    await page.route('**/images?imageId=*', goneMeanwhile, { times: 1 });
    await locators.add.click();
    await expect(on(page).main.locators.alerts).toHaveText(message('errors.uploadNetwork'));
    await expect(locators.add).toHaveAttribute('aria-disabled', 'true');
    await expect(locators.add).toHaveAccessibleDescription(/This needs a network\.$/);
    expect(uploads.requests()).toBe(0);
    await network.restore();
    await expect(locators.section).toBeHidden();
    expect(uploads.storedFor(RIDE_THAT_FITS)).toHaveLength(2);
  },
);

roadTest('a full ride leaves the rest waiting and says so', async ({ collectionApi, on, page }) => {
  const uploads = await acceptPhotos(page);
  uploads.leaveRoomFor(RIDE_THAT_FITS, 1);
  uploads.refuseNext({ status: 400, error: 'errors.imageUnreadable' });
  const { do: act, locators } = on(page).roadNote;
  addRideOfSecondDay(collectionApi);
  await openTrip(page, { on, trip: WEEKEND });
  await act.choosePhotos(pictures(4));
  await locators.add.click();
  // One is damaged, one finds room, and the third is told that there is no more.
  await expect(on(page).main.locators.alerts).toHaveText([
    message('errors.imageUnreadable'),
    message('errors.tourImageLimit', { max: 20 }),
  ]);
  await expect(locators.add).toHaveText(message('waiting.add.other', { count: 3, number: 2 }));
  expect(uploads.storedFor(RIDE_THAT_FITS)).toHaveLength(1);
  expect(uploads.requests()).toBe(3);
});

roadTest('at most 30 wait, and they can be thrown away', async ({ on, page, weatherApi }) => {
  const { do: act, locators } = on(page).roadNote;
  const { alerts, toastActions } = on(page).main.locators;
  await openTrip(page, { on, trip: WEEKEND });
  const film = { name: 'film.mp4', mimeType: 'video/mp4', buffer: Buffer.from('film') };
  await act.choosePhotos([film, ...pictures(29)]);
  await expect(alerts).toHaveText(message('errors.imageType'));
  await expect(locators.rows).toContainText(['29 photos']);
  await weatherApi.setClock('2090-06-04T08:00:00+02:00');
  await openTrip(page, { on, trip: WEEKEND });
  await act.choosePhotos(pictures(2));
  await expect(alerts.last()).toHaveText(message('waiting.full'));
  await expect(locators.rows).toContainText(['29 photos', '1 photo']);

  await locators.discard.first().click();
  await expect(locators.rows).toHaveCount(1);
  await toastActions.click();
  await expect(locators.rows).toContainText(['29 photos', '1 photo']);
  await locators.discard.first().click();
  await expect(locators.rows).toHaveCount(1);
  await locators.discard.click();
  await expect(locators.section).toBeHidden();
  await openTrip(page, { on, trip: WEEKEND });
  await expect(locators.section).toBeHidden();
});

roadTest(
  'photos go with their trip, wherever it is deleted',
  async ({ collectionApi, on, page }) => {
    const act = on(page).roadNote.do;
    const waiting = () =>
      page.evaluate<number>(`(async () => {
      const { offlineStore } = await import('/ui/offlineStore.js');
      return (await offlineStore.photos.of('local-dev-user')).length;
    })()`);
    await openTrip(page, { on, trip: LONG_TRIP });
    await act.choosePhotos(pictures(1));
    await expect(on(page).roadNote.locators.rows).toHaveCount(1);
    await openTrip(page, { on, trip: WEEKEND });
    await act.choosePhotos(pictures(2));
    await expect(on(page).roadNote.locators.rows).toHaveCount(1);
    expect(await waiting()).toBe(3);

    collectionApi.remove(LONG_TRIP.id);
    await openTrip(page, { on, trip: WEEKEND });
    await expect.poll(waiting).toBe(2);
    await on(page).trip.do.delete();
    // Ends the time for Undo.
    await on(page).main.do.hidePage();
    await expect.poll(waiting).toBe(0);
  },
);
