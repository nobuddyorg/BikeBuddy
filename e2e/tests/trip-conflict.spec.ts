import { expect, staticTest } from '../fixtures/api-mocks';
import { english, refuseSaves } from '../fixtures/collection-journeys';
import {
  accountWith,
  dayOf,
  openTrip,
  saveTripElsewhere,
  storedTrip,
} from '../fixtures/trip-journeys';
import { WEEKEND } from '../fixtures/trips';

// The same trip on two devices, and a save that does not get through: nothing the rider did is lost.

staticTest.use({
  mockAccount: accountWith(WEEKEND),
  allowedConsoleErrors: { matching: [/status of (409|500)/] },
});

/** Day 3 gets a note on the other device. */
const NOTE = 'From the phone';
const withNote = () => ({
  days: WEEKEND.days.map((day, index) => (index === 2 ? { ...day, note: NOTE } : day)),
});

staticTest('keeps what was changed on both', async ({ collectionApi, on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  saveTripElsewhere(collectionApi, { trip: WEEKEND, change: withNote() });
  const { trip } = on(page);
  await on(page).tripDay(1).do.choose('optional');
  await expect(trip.locators.saveStatus).toHaveText(english['collection.alsoChanged']);
  const { days } = storedTrip(collectionApi, WEEKEND);
  expect([days[0].optional, days[2].note]).toEqual([true, NOTE]);
  await on(page).tripDay(3).do.toggle();
  await expect(on(page).tripDay(3)()).toContainText(NOTE);
});

staticTest('closes the day that is gone elsewhere', async ({ collectionApi, on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  await on(page).tripDay(2).do.toggle();
  const { days } = WEEKEND;
  saveTripElsewhere(collectionApi, {
    trip: WEEKEND,
    change: { days: days.filter(({ id }) => id !== dayOf(WEEKEND, 2).id) },
  });
  await on(page).tripDay(1).do.choose('optional');
  await expect(on(page).trip.locators.days).toHaveCount(2);
  await expect(on(page).tripDay(2).locators.head).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(() => storedTrip(collectionApi, WEEKEND).days.length).toBe(2);
});

staticTest(
  'takes back only what came after the other device',
  async ({ collectionApi, on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { trip } = on(page);
    const { buttons, saveStatus } = trip.locators;
    const optional = () =>
      storedTrip(collectionApi, WEEKEND).days.map((day) => day.optional === true);
    saveTripElsewhere(collectionApi, { trip: WEEKEND, change: withNote() });
    await on(page).tripDay(1).do.choose('optional');
    await expect(saveStatus).toHaveText(english['collection.alsoChanged']);
    // The trip as it was before would take the other device's note with it.
    await expect(buttons.undo).toBeDisabled();

    await on(page).tripDay(2).do.choose('optional');
    await expect.poll(optional).toEqual([true, true, false]);
    await trip.do.undo();
    await expect(buttons.undo).toBeDisabled();
    await expect.poll(optional).toEqual([true, false, false]);
    expect(dayOf(storedTrip(collectionApi, WEEKEND), 3).note).toBe(NOTE);
  },
);

staticTest('saves again what did not get through', async ({ collectionApi, on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const accept = await refuseSaves(page, { status: 500, error: 'errors.unexpected' });
  const { trip } = on(page);
  await on(page).tripDay(2).do.choose('delete');
  await expect(trip.locators.saveStatus).toHaveText(english['collection.notSaved']);
  await accept();
  await page.reload();
  await expect(trip.locators.days).toHaveCount(2);
  await expect.poll(() => storedTrip(collectionApi, WEEKEND).days.length).toBe(2);
});
