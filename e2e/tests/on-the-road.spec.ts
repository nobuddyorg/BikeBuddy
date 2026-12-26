import { expect } from '../fixtures/api-mocks';
import { RIDE_A_DAY_LATER, RIDE_ELSEWHERE, RIDE_THAT_FITS } from '../fixtures/road-rides';
import { roadTest } from '../fixtures/road-test';
import { openPlan, storedTrip } from '../fixtures/trip-journeys';
import { WEEKEND } from '../fixtures/trips';

roadTest.use({
  mockAccount: { tours: [RIDE_THAT_FITS, RIDE_A_DAY_LATER, RIDE_ELSEWHERE], trips: [WEEKEND] },
});

const [firstDay, secondDay, thirdDay] = WEEKEND.days;

roadTest(
  'a trip ends where the rider wants it to, and goes on again',
  async ({ collectionApi, on, page }) => {
    const skippedDays = () =>
      storedTrip(collectionApi, WEEKEND)
        .days.filter(({ skipped }) => skipped)
        .map(({ id }) => id);
    await openPlan(page, { on, trip: WEEKEND });

    await on(page).tripDay(3).do.openMenu();
    await expect(on(page).tripDay(3).entry('skip')).toBeVisible();
    await expect(on(page).tripDay(3).entry('end-here')).toBeHidden();
    await page.keyboard.press('Escape');

    await on(page).tripDay(1).do.choose('end-here');
    await expect.poll(skippedDays).toEqual([secondDay.id, thirdDay.id]);
    await on(page).main.locators.toasts.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(skippedDays).toEqual([]);
    expect(storedTrip(collectionApi, WEEKEND).days[0]).toEqual(firstDay);
  },
);

roadTest.describe('without a network', () => {
  // What fails there, a browser reports by itself.
  roadTest.use({
    allowedConsoleErrors: {
      matching: [/net::ERR_INTERNET_DISCONNECTED/, /TypeError: Failed to fetch/],
    },
  });

  roadTest('the page itself opens from this device', async ({ network, on, page }) => {
    await page.goto('/');
    await expect(on(page).list.row(RIDE_THAT_FITS.name)()).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
    await network.cut();
    await page.goto('/?again');
    await expect(on(page).main.locators.buttons.upload).toBeVisible();
    await network.restore();
    await page.goto('/');
    await expect(on(page).list.row(RIDE_THAT_FITS.name)()).toBeVisible();
  });
});

roadTest(
  'a trip that was asked for is there once the network answers again',
  async ({ network, on, page }) => {
    await page.goto('/');
    await on(page).tabs.do.showPlanned();
    await expect(on(page).trips.row(WEEKEND.name)).toBeVisible();
    await network.hang();
    await on(page).trips.row(WEEKEND.name).click();
    await expect(on(page).trip.locators.days).toHaveCount(0);
    await network.restore();
    await expect(on(page).trip.locators.days).toHaveCount(WEEKEND.days.length);
  },
);

roadTest(
  'this device keeps things for one rider, and forgets all of them',
  async ({ on, page }) => {
    await page.goto('/');
    // Or the page would claim it for its own rider in between.
    await expect.poll(on(page).device.kept).toMatchObject({ riderId: 'local-dev-user' });
    const found = await page.evaluate(`(async () => {
    const { offlineStore } = await import('/ui/offlineStore.js');
    await offlineStore.clear();
    const nobody = await offlineStore.riderId();
    const refused = await offlineStore.trips.put({ id: 'trip', riderId: 'anna' }).catch(() => 'refused');
    await offlineStore.claim('anna');
    await offlineStore.trips.put({ id: 'trip', riderId: 'anna', name: 'Before' });
    await offlineStore.trips.put({ id: 'trip', riderId: 'anna', name: 'After' });
    await offlineStore.changes.put({ id: 'trip', riderId: 'anna', operations: [] });
    await offlineStore.photos.put({ id: 'one', riderId: 'anna', picture: new Blob(['light']) });
    await offlineStore.photos.put({ id: 'two', riderId: 'anna' });
    await offlineStore.photos.remove('two');
    const photos = await offlineStore.photos.of('anna');
    const kept = {
      rider: await offlineStore.riderId(),
      trips: (await offlineStore.trips.of('anna')).map(({ name }) => name),
      ofSomebodyElse: await offlineStore.trips.of('ben'),
      pictures: await Promise.all(photos.map(({ picture }) => picture.text())),
    };
    await offlineStore.clear();
    const left = await Promise.all(
      ['trips', 'changes', 'photos'].map((name) => offlineStore[name].of('anna')),
    );
    return { nobody, refused, ...kept, left };
  })()`);
    expect(found).toEqual({
      nobody: '',
      refused: 'refused',
      rider: 'anna',
      trips: ['After'],
      ofSomebodyElse: [],
      pictures: ['light'],
      left: [[], [], []],
    });
  },
);
