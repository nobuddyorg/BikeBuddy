import type { Page } from '@playwright/test';
import { expect, staticTest } from '../fixtures/api-mocks';
import { ENGLISH_BOOKING, GERMAN_BOOKING, UNCLEAR_BOOKING } from '../fixtures/booking-texts';
import { english } from '../fixtures/collection-journeys';
import type { On } from '../fixtures/planner-journeys';
import { accountWith, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { TWELVE_DAYS, WEEKEND } from '../fixtures/trips';
import { cardOf } from '../pages/dialog-card';

// The details of a hotel: its booking beside the trip, a pasted booking text, and alternatives.

staticTest.use({ mockAccount: accountWith(WEEKEND, TWELVE_DAYS) });

const [GATE, CANAL, VINEYARD] = WEEKEND.stays;

async function openStay(page: Page, on: On, night: number) {
  await openTrip(page, { on, trip: WEEKEND });
  await on(page).stay.do.open(night);
}

staticTest(
  'a hotel gets booked, and the trip says whether that fits',
  async ({ on, page, collectionApi }) => {
    await openStay(page, on, 2);
    const { stay } = on(page);
    const { locators } = stay;
    await expect(locators.title).toHaveText(CANAL.name);
    await expect(locators.about).toHaveText('Day 2 · Sat 3 Jun · 1 night');
    await expect(locators.bookedFrom).toBeHidden();
    await expect(locators.bookingFit).toHaveText('');

    // The nights of the trip are the likely ones.
    await locators.status.selectOption('booked');
    await expect(locators.bookedFrom).toHaveValue('2090-06-03');
    await expect(locators.bookedNights).toHaveValue('1');
    await expect(locators.bookingFit).toHaveText('The booking fits.');
    await locators.bookedNights.fill('2');
    await expect(locators.bookingFit).toContainText('2 nights');
    await locators.bookedFrom.fill('2090-06-10');
    await expect(locators.bookingFit).toHaveText(
      'Booked from Sat 10 Jun, you arrive on Sat 3 Jun.',
    );

    await locators.checkInFrom.fill('15:00');
    await expect(locators.arrival).toContainText('before check-in');
    await locators.checkInUntil.fill('10:00');
    await locators.checkInFrom.fill('08:00');
    await expect(locators.arrival).toContainText('after check-in ends');

    await locators.phone.fill('+33 3 11 11 11 11');
    await locators.website.fill('hotel.example/rooms');
    await expect(locators.openWebsite).toHaveAttribute('href', 'https://hotel.example/rooms');
    await locators.price.fill('120');
    await locators.note.fill('Garage behind the house');
    await stay.do.save();
    await expect(stay()).toBeHidden();
    await expect
      .poll(() => storedTrip(collectionApi, WEEKEND).stays.find(({ id }) => id === CANAL.id))
      .toMatchObject({
        status: 'booked',
        bookedFrom: '2090-06-10',
        bookedNights: 2,
        checkInFromMinute: 480,
        checkInUntilMinute: 600,
        phone: '+33 3 11 11 11 11',
        website: 'https://hotel.example/rooms',
        price: { amount: 120, currency: 'EUR' },
        note: 'Garage behind the house',
      });
  },
);

staticTest('what no phone and no link is, is not stored', async ({ on, page }) => {
  await openStay(page, on, 1);
  const { stay } = on(page);
  await stay.locators.phone.fill('ask at the desk');
  await stay.do.save();
  await expect(stay()).toBeVisible();
  await expect(stay.locators.phone).toBeFocused();
  await stay.locators.phone.fill('');
  await stay.locators.website.fill('no link');
  await expect(stay.locators.openWebsite).toBeHidden();
  await stay.do.save();
  await expect(stay.locators.website).toBeFocused();
});

staticTest('what is typed survives closing the dialog', async ({ on, page }) => {
  await openStay(page, on, 2);
  const { stay } = on(page);
  await stay.locators.status.selectOption('booked');
  await stay.locators.note.fill('Ask for a room at the back');
  await expect(stay.locators.unsaved).toBeHidden();
  await stay.do.close();
  await stay.do.open(2);
  await expect(stay.locators.unsaved).toHaveText(english['stay.unsaved']);
  await expect(stay.locators.status).toHaveValue('booked');
  await expect(stay.locators.bookedNights).toHaveValue('1');
  await expect(stay.locators.note).toHaveValue('Ask for a room at the back');
  await stay.do.save();
  await stay.do.open(2);
  await expect(stay.locators.unsaved).toBeHidden();
});

staticTest(
  'a German booking text fills the fields after a look',
  async ({ on, page, collectionApi }) => {
    const sent: string[] = [];
    page.on('request', (request) => sent.push(request.postData() ?? ''));
    await openStay(page, on, 2);
    const { stay } = on(page);
    const { paste } = stay.locators;
    await stay.do.readBooking(GERMAN_BOOKING);
    await expect(paste.details.first()).toContainText('3 Jun 2090 · 1 night');
    const address = paste.details.filter({ hasText: 'Quai 5' });
    await expect(address).toContainText(`instead of: ${CANAL.address}`);
    // Nothing is taken over yet, and one detail stays as it was.
    await expect(stay.locators.checkInFrom).toHaveValue('');
    await address.getByRole('checkbox').uncheck();
    await paste.take.click();

    await expect(paste.dialog).toBeHidden();
    await expect(stay.locators.status).toHaveValue('booked');
    await expect(stay.locators.bookingFit).toHaveText('The booking fits.');
    await expect(stay.locators.checkInUntil).toHaveValue('22:00');
    await stay.do.save();
    await expect
      .poll(() => storedTrip(collectionApi, WEEKEND).stays.find(({ id }) => id === CANAL.id))
      .toMatchObject({
        status: 'booked',
        bookedFrom: '2090-06-03',
        checkInFromMinute: 900,
        checkOutUntilMinute: 660,
        phone: '+33 3 00 00 00 00',
        address: CANAL.address,
      });
    expect(sent.join()).not.toContain('Anreise');
  },
);

staticTest('an English booking for other nights is told apart', async ({ on, page }) => {
  await openStay(page, on, 2);
  const { stay } = on(page);
  await stay.do.readBooking(ENGLISH_BOOKING);
  await stay.locators.paste.take.click();
  await expect(stay.locators.bookingFit).toHaveText(
    'Booked from Sun 4 Jun, you arrive on Sat 3 Jun.',
  );
  await expect(stay.locators.bookedNights).toHaveValue('2');
  await expect(stay.locators.checkInUntil).toHaveValue('21:30');
});

staticTest('a date that can be read in two ways is asked about', async ({ on, page }) => {
  await openStay(page, on, 2);
  const { stay } = on(page);
  const { paste } = stay.locators;
  await stay.do.readBooking(UNCLEAR_BOOKING);
  await expect(paste.details).toContainText(english['stay.pasteUnclear']);
  await expect(paste.details.getByRole('radio')).toHaveCount(2);
  await paste.details.getByRole('radio', { name: '6 Mar 2090' }).check();
  await paste.take.click();
  await expect(stay.locators.bookedFrom).toHaveValue('2090-03-06');
});

staticTest('a text without a booking says so, and is forgotten', async ({ on, page }) => {
  await openStay(page, on, 2);
  const { paste, buttons } = on(page).stay.locators;
  await on(page).stay.do.readBooking('See you soon!');
  await expect(paste.status).toHaveText(english['stay.pasteNothing']);
  await expect(paste.take).toBeHidden();
  await paste.close.click();
  await buttons.paste.click();
  await expect(paste.text).toHaveValue('');
  await expect(paste.status).toHaveText('');
});

staticTest('alternatives are compared, and one is taken', async ({ on, page, collectionApi }) => {
  await openStay(page, on, 2);
  const { stay, main, trip } = on(page);
  const { compare, buttons } = stay.locators;
  await expect(stay.locators.alternatives).toHaveText(VINEYARD.name);
  await buttons.compare.click();
  await expect(compare.choices).toHaveCount(2);
  await compare.close.click();
  await expect(buttons.compare).toBeFocused();
  await buttons.compare.click();
  await expect(compare.choices.first()).toContainText(english['stay.chosen']);
  await expect(compare.choices.nth(1)).toContainText(/Day 2: .* · Day 3: /);
  await on(page).a11y.check('alternatives beside each other');
  await compare.choices.nth(1).getByRole('button', { name: english['stay.take'] }).click();
  await expect(compare.dialog).toBeHidden();
  await expect(stay()).toBeHidden();
  await expect(main.locators.toasts).toContainText('Day 2');
  await expect(trip.locators.nights.nth(1)).toContainText(VINEYARD.name);
  await expect.poll(() => storedTrip(collectionApi, WEEKEND).days[1].end.stayId).toBe(VINEYARD.id);
});

staticTest('an alternative is found, looked at and removed', async ({ on, page }) => {
  await openStay(page, on, 1);
  const { moveNight, stay } = on(page);
  const { alternatives, buttons, compare, title } = stay.locators;
  await expect(buttons.remove).toBeHidden();
  await buttons.addAlternative.click();
  await expect(moveNight.locators.now).toContainText(GATE.name);
  await expect(moveNight.locators.buttons.push).toBeHidden();
  await moveNight.locators.buttons.nearby.click();
  await moveNight.locators.places.filter({ hasText: 'Inn on the Pass' }).click();
  await expect(moveNight()).toBeHidden();

  // The details are still there, and know of it.
  await expect(alternatives).toHaveText('Inn on the Pass');
  await buttons.compare.click();
  await compare.choices.nth(1).getByRole('button', { name: english['stay.details'] }).click();
  await expect(title).toHaveText('Inn on the Pass');
  await expect(buttons.take).toBeVisible();
  await expect(buttons.move).toBeHidden();
  await stay.do.showMore();
  await buttons.remove.click();
  await expect(stay()).toBeHidden();
  await stay.do.open(1);
  await expect(buttons.compare).toBeHidden();
  await stay.do.close();
  await on(page).main.do.undo();
  await stay.do.open(1);
  await expect(alternatives).toHaveText('Inn on the Pass');
});

staticTest('moving from the details keeps what was typed', async ({ on, page, collectionApi }) => {
  await openStay(page, on, 1);
  const { moveNight, stay } = on(page);
  await stay.locators.note.fill('Confirmed by phone');
  await stay.locators.buttons.move.click();
  await expect(moveNight.locators.now).toContainText(GATE.name);
  await expect
    .poll(() => storedTrip(collectionApi, WEEKEND).stays.find(({ id }) => id === GATE.id)?.note)
    .toBe('Confirmed by phone');
  await moveNight.locators.buttons.close.click();
  await expect(stay.locators.buttons.move).toBeFocused();
  await expect(stay.locators.note).toHaveValue('Confirmed by phone');
  await stay.locators.buttons.move.click();
  await moveNight.locators.buttons.leaveOpen.click();
  await expect(moveNight()).toBeHidden();
  await expect(stay()).toBeHidden();
});

staticTest('the morning after may start elsewhere', async ({ on, page, collectionApi }) => {
  await openStay(page, on, 1);
  const { stay } = on(page);
  const { morning } = stay.locators;
  const morningOf = () =>
    storedTrip(collectionApi, WEEKEND).stays.find(({ id }) => id === GATE.id)?.wakeUpAt?.name;
  await stay.do.showMore();
  await morning.field.fill('Rüdesheim');
  await morning.field.press('Enter');
  await morning.places.first().click();
  await expect(morning.place).toHaveText('In the morning from Rüdesheim');
  await expect.poll(morningOf).toBe('Rüdesheim');
  await morning.remove.click();
  await expect(morning.field).toBeVisible();
  await expect.poll(morningOf).toBeUndefined();
});

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: { width: 320, height: 640 } });

  staticTest('all details can be reached, saved and are accessible', async ({ on, page }) => {
    await openStay(page, on, 1);
    const { a11y, stay } = on(page);
    await expect(stay.locators.buttons.save).toBeInViewport();
    await stay.do.showMore();
    await a11y.check('the details of a hotel');
    const { scrollWidth, clientWidth } = await cardOf(stay()).evaluate((modal) => ({
      scrollWidth: modal.scrollWidth,
      clientWidth: modal.clientWidth,
    }));
    expect(scrollWidth).toBe(clientWidth);
    await stay.do.readBooking(GERMAN_BOOKING);
    await expect(stay.locators.paste.take).toBeVisible();
    await a11y.check('what a booking text says');
  });
});
