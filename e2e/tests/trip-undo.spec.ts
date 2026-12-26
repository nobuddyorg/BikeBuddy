import { expect, staticTest } from '../fixtures/api-mocks';
import { english, message } from '../fixtures/collection-journeys';
import { accountWith, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { TWELVE_DAYS, WEEKEND } from '../fixtures/trips';

// Everything in a trip can be taken back, one step after the other, and what takes something away offers
// it where the rider is looking.

staticTest.use({ mockAccount: accountWith(WEEKEND, TWELVE_DAYS) });

staticTest('takes back one change after the other', async ({ collectionApi, on, page }) => {
  const planned = () => {
    const { days, stays, ideas, defaults, start } = storedTrip(collectionApi, WEEKEND);
    return { days, stays, ideas, defaults, start };
  };
  const before = planned();
  await openTrip(page, { on, trip: WEEKEND });
  const { trip } = on(page);
  const { status, buttons } = trip.locators;
  await on(page).tripDay(1).do.choose('later');
  await on(page).tripDay(2).do.choose('transfer');
  await on(page).tripDay(2).do.choose('split');
  await trip.do.choose('Bad Dürkheim');
  await on(page).tripDay(1).do.choose('delete');
  await trip.do.reverse();
  await expect.poll(planned).not.toEqual(before);

  const label = message('trip.undoStep', { change: english['trip.did.reversed'] });
  await expect(buttons.undo).toHaveAttribute('aria-label', label);
  for (const did of [
    english['trip.did.reversed'],
    message('trip.did.dayDeleted', { number: 1 }),
    message('trip.did.daySplit', { number: 2 }),
    message('trip.did.daySettings', { number: 2 }),
    message('trip.did.dayMoved', { number: 1 }),
  ]) {
    await trip.do.undo();
    await expect(status).toHaveText(message('trip.undone', { change: did }));
  }
  await expect(buttons.undo).toBeDisabled();
  await expect.poll(planned).toEqual(before);
});

staticTest('brings a deleted day back from its notice', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const { main, trip } = on(page);
  const { toasts } = main.locators;
  await on(page).tripDay(2).do.choose('delete');
  await expect(toasts).toHaveText([new RegExp(message('trip.did.dayDeleted', { number: 2 }))]);
  await expect(trip.locators.days).toHaveCount(2);
  await main.do.undo();
  await expect(trip.locators.days).toHaveCount(3);
  await expect(toasts).toHaveCount(0);

  // Its Undo would take back the next change instead.
  await on(page).tripDay(2).do.choose('skip');
  await expect(toasts).toHaveCount(1);
  await on(page).tripDay(1).do.choose('optional');
  await expect(toasts).toHaveCount(0);
});

staticTest('takes presses of the same button back together', async ({ on, page }) => {
  await openTrip(page, { on, trip: TWELVE_DAYS });
  const { trip } = on(page);
  const { restCount, moreRests } = on(page).tripNight(2).locators;
  await moreRests.click();
  await moreRests.click();
  await moreRests.click();
  await expect(restCount).toHaveText('4 rest days');
  await trip.do.undo();
  await expect(restCount).toHaveText('1 rest day');
});

staticTest('leaves the keys to a field that is typed in', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const { trip } = on(page);
  await on(page).tripDay(1).do.choose('optional');
  await on(page).tripDay(1).do.choose('note');
  await page.keyboard.type('Wine');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Escape');
  await expect(on(page).tripDay(1).locators.head).toContainText(english['trip.optionalDay']);
  await page.keyboard.press('Control+z');
  await expect(on(page).tripDay(1).locators.head).not.toContainText(english['trip.optionalDay']);
  await expect(trip.locators.buttons.undo).toBeDisabled();
});

staticTest('is over once the trip is closed', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const { trip, trips, main } = on(page);
  await on(page).tripDay(2).do.choose('delete');
  await trip.do.close();
  await expect(main.locators.toasts).toHaveCount(0);
  await trips.row(TWELVE_DAYS.name).click();
  await expect(trip.locators.title).toHaveText(TWELVE_DAYS.name);
  await expect(trip.locators.buttons.undo).toBeDisabled();
});
