import { GERMAN_BOOKING } from '../fixtures/booking-texts';
import { english } from '../fixtures/collection-journeys';
import { TWELVE_DAYS, WEEKEND } from '../fixtures/trips';
import { expect, fullstackTest } from './fullstack-test';
import { openStoredTrip, storedDay, storedNights, storedStay, storedTrip } from './trip-steps';

// Where to sleep: the hotels of a trip hang together by their ids, their bookings and what is still to
// cancel, and the API refuses a trip where one of them is missing.

const [GATE, CANAL, VINEYARD] = WEEKEND.stays.map(({ name }) => name);

fullstackTest('a booking is read and kept', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { stay } = on(page);
  await stay.do.open(2);
  await stay.do.readBooking(GERMAN_BOOKING);
  await stay.locators.paste.take.click();
  await stay.locators.price.fill('129.50');
  await stay.locators.website.fill('canal.example/rooms');
  await stay.locators.note.fill('Garage behind the house');
  await stay.do.save();
  await expect
    .poll(() => storedStay('Hotel am Kanal'))
    .toMatchObject({
      address: 'Quai 5, 68000 Colmar',
      status: 'booked',
      bookedFrom: '2090-06-03',
      bookedNights: 1,
      checkInFromMinute: 15 * 60,
      checkInUntilMinute: 22 * 60,
      checkOutUntilMinute: 11 * 60,
      phone: '+33 3 00 00 00 00',
      website: 'https://canal.example/rooms',
      price: { amount: 129.5, currency: 'EUR' },
      note: 'Garage behind the house',
    });
});

fullstackTest('a booking is left and cancelled', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { moveNight, trip, tripNight } = on(page);
  await moveNight.do.open(1);
  await moveNight.locators.buttons.nearby.click();
  await moveNight.locators.places.filter({ hasText: 'Hotel at the Mill' }).click();
  await expect.poll(storedNights).toEqual(['Hotel at the Mill', CANAL, 'start']);
  expect(await storedStay(GATE)).toMatchObject({ status: 'toCancel' });
  expect(await storedStay('Hotel at the Mill')).toMatchObject({
    status: 'idea',
    website: 'https://mill.example/',
    checkOutUntilMinute: 10 * 60,
  });

  await page.reload();
  await expect(tripNight(1)()).toContainText('Hotel at the Mill');
  await expect(trip.locators.toCancel).toContainText(GATE);
  await trip.do.settleHint(GATE);
  await expect(trip.locators.toCancel).toBeHidden();
  await expect
    .poll(() => storedStay(GATE))
    .toMatchObject({ status: 'cancelled', price: { amount: 96 } });
});

fullstackTest('alternatives are found, compared and chosen', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { moveNight, stay, trip } = on(page);
  const { buttons, compare, morning } = stay.locators;
  await stay.do.open(2);
  await buttons.addAlternative.click();
  await moveNight.do.searchFor('Rüdesheim');
  await moveNight.locators.places.first().click();
  const canalId = (await storedStay(CANAL))?.id;
  await expect.poll(() => storedStay('Rüdesheim')).toMatchObject({ alternativeTo: canalId });

  // The hotel it is an alternative to is still open.
  await expect(stay.locators.title).toHaveText(CANAL);
  await buttons.compare.click();
  await expect(compare.choices).toHaveCount(3);
  await compare.choices
    .filter({ hasText: VINEYARD })
    .getByRole('button', { name: english['stay.take'] })
    .click();
  await expect.poll(storedNights).toEqual([GATE, VINEYARD, 'start']);
  // Now the others are the alternatives.
  const vineyard = await storedStay(VINEYARD);
  expect(vineyard).not.toHaveProperty('alternativeTo');
  for (const name of [CANAL, 'Rüdesheim']) {
    expect(await storedStay(name)).toMatchObject({ alternativeTo: vineyard?.id });
  }

  await page.reload();
  await stay.do.open(2);
  await expect(stay.locators.title).toHaveText(VINEYARD);
  await stay.do.showMore();
  await morning.field.fill('Rüdesheim');
  await morning.field.press('Enter');
  await morning.places.last().click();
  await expect
    .poll(() => storedStay(VINEYARD))
    .toMatchObject({ wakeUpAt: { name: 'Rüdesheim am Rhein' } });
  await buttons.compare.click();
  await compare.choices
    .filter({ hasText: CANAL })
    .getByRole('button', { name: english['stay.details'] })
    .click();
  await expect(stay.locators.title).toHaveText(CANAL);
  await stay.do.showMore();
  await buttons.remove.click();
  await expect.poll(() => storedStay(CANAL)).toBeUndefined();
  await expect(trip.locators.nights.nth(1)).toContainText(VINEYARD);
});

fullstackTest('a night is pushed along the route', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: TWELVE_DAYS });
  const { moveNight } = on(page);
  const { buttons, pushValue } = moveNight.locators;
  await moveNight.do.open(1);
  await buttons.push.click();
  await expect(pushValue).toContainText('Day 1');
  await moveNight.do.pushTo(130);
  await buttons.sleepHere.click();
  await expect(moveNight()).toBeHidden();
  // A mere place to sleep moves itself; nothing of it would be lost.
  const [{ id: stayId, lat, lon }] = TWELVE_DAYS.stays;
  await expect
    .poll(async () => {
      const { days, stays } = await storedTrip();
      const { lat: movedLat, lon: movedLon } = stays.find(({ id }) => id === stayId) ?? {
        lat,
        lon,
      };
      return [days[0].end.stayId === stayId, movedLat === lat && movedLon === lon];
    })
    .toEqual([true, false]);
});

fullstackTest('nights are moved together and left open', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: TWELVE_DAYS });
  const { moveNight, trip, tripNight } = on(page);
  const { buttons, whichNights } = moveNight.locators;
  await moveNight.do.open(2);
  await moveNight.do.searchFor('Rüdesheim');
  await moveNight.locators.places.first().click();
  await whichNights.getByRole('button', { name: 'All 3 nights' }).click();
  await expect
    .poll(async () => (await storedNights()).slice(1, 4))
    .toEqual(['Rüdesheim', 'Rüdesheim', 'Rüdesheim']);
  await tripNight(2).locators.fewerRests.click();
  await expect.poll(async () => (await storedTrip()).days.length).toBe(11);

  await moveNight.do.open(3);
  await buttons.leaveOpen.click();
  await expect.poll(async () => (await storedDay(4)).end).toEqual({ kind: 'open' });
  await trip.do.addDay();
  await buttons.atStart.click();
  await expect.poll(async () => (await storedTrip()).days.at(-1)?.end).toEqual({ kind: 'start' });

  await page.reload();
  await expect(tripNight(3)()).toContainText(english['trip.openNight']);
  await expect(tripNight(2)()).toContainText('Rüdesheim');
});
