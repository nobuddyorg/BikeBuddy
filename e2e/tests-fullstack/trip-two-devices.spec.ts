import { english } from '../fixtures/collection-journeys';
import { WEEKEND } from '../fixtures/trips';
import { expect, fullstackTest } from './fullstack-test';
import { devUserTrips } from './store';
import {
  changeOnAnotherDevice,
  openStoredTrip,
  storedDay,
  storedStay,
  storedTrip,
} from './trip-steps';

// One trip on two devices, over the revisions the API counts: what still fits is kept of both, and what
// does not is said. The other device talks to the API itself.

// The browser logs a save that came too late, or never arrived, as a console error.
fullstackTest.use({
  allowedConsoleErrors: { matching: [/status of (404|409|503) .*\/api\/v1\/collections\//] },
});

const [FIRST, SECOND, THIRD] = WEEKEND.days;

fullstackTest('both changes are kept', async ({ on, page, request, seed }) => {
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { stay, trip, tripDay } = on(page);
  await changeOnAnotherDevice(request, ({ days, stays }) => ({
    description: 'From the phone',
    days: days.map((day) => (day.id === THIRD.id ? { ...day, note: 'Fuel up first.' } : day)),
    stays: stays.map((one, index) => (index === 0 ? { ...one, note: 'Late arrival' } : one)),
  }));
  await stay.do.open(1);
  await stay.locators.phone.fill('+49 30 000000');
  await stay.do.save();

  await expect(trip.locators.saveStatus).toHaveText(english['collection.alsoChanged']);
  await expect(trip.locators.description).toHaveText('From the phone');
  await tripDay(3).do.toggle();
  await expect(tripDay(3)()).toContainText('Fuel up first.');
  expect(await storedDay(3)).toMatchObject({ note: 'Fuel up first.' });
  expect(await storedStay(WEEKEND.stays[0].name)).toMatchObject({
    phone: '+49 30 000000',
    note: 'Late arrival',
    status: 'booked',
  });
});

fullstackTest('what no longer fits is left out, and said', async ({ on, page, request, seed }) => {
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { trip, tripDay } = on(page);
  await changeOnAnotherDevice(request, ({ days }) => ({
    days: days.filter(({ id }) => id !== SECOND.id),
  }));
  // Both within one save: the day of the first is gone, that of the second is not.
  await tripDay(2).do.choose('optional');
  await tripDay(1).do.choose('transfer');

  await expect(trip.locators.saveStatus).toHaveText(english['collection.partlyMerged']);
  await expect(trip.locators.days).toHaveCount(2);
  const { days } = await storedTrip();
  expect(days.map(({ id, transfer = false }) => ({ id, transfer }))).toEqual([
    { id: FIRST.id, transfer: true },
    { id: THIRD.id, transfer: false },
  ]);
});

fullstackTest('a save whose answer got lost counts once', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { trip, tripNight } = on(page);
  let isLost = false;
  await page.route('**/api/v1/collections/*', async (route) => {
    if (isLost || route.request().method() !== 'PUT') return route.fallback();
    isLost = true;
    await route.fetch();
    return route.fulfill({ status: 503, body: '{}' });
  });
  await tripNight(2).locators.hotel.click();
  await tripNight(2).locators.moreRests.click();
  await expect(trip.locators.saveStatus).toHaveText(english['collection.notSaved']);
  await expect(trip.locators.saveStatus).toHaveText(english['collection.saved']);
  const { days, revision } = await storedTrip();
  expect([days.length, revision]).toEqual([WEEKEND.days.length + 1, 2]);
});

fullstackTest(
  'a trip deleted elsewhere does not come back',
  async ({ on, page, request, seed }) => {
    await openStoredTrip(page, { on, seed, trip: WEEKEND });
    const { main, trip, trips, tripDay } = on(page);
    expect((await request.delete(`/api/v1/collections/${WEEKEND.id}`)).status()).toBe(204);
    await tripDay(1).do.choose('optional');

    await expect(main.locators.alerts).toContainText(english['errors.collectionNotFound']);
    await expect(trip()).toBeHidden();
    await expect(trips.row(WEEKEND.name)).toBeHidden();
    expect(await devUserTrips()).toEqual([]);
  },
);
