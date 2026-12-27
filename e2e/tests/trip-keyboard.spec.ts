import type { Locator, Page } from '@playwright/test';
import { expect, staticTest } from '../fixtures/api-mocks';
import { english, message } from '../fixtures/collection-journeys';
import { accountWith, openTrip } from '../fixtures/trip-journeys';
import { TWELVE_DAYS, WEEKEND } from '../fixtures/trips';

// A trip without a mouse, and what a screen reader hears of it. The focus stays with what it was on,
// however often the list is drawn anew.

staticTest.use({ mockAccount: accountWith(WEEKEND, TWELVE_DAYS) });

/** Opens the menu the focus is on and goes on to this entry. */
async function takeEntry(page: Page, entry: Locator) {
  await page.keyboard.press('Enter');
  await expect(entry).toBeVisible();
  const isThere = () => entry.evaluate((element) => element === document.activeElement);
  for (let steps = 0; steps < 20 && !(await isThere()); steps++) {
    await page.keyboard.press('Tab');
  }
  await expect(entry).toBeFocused();
  await page.keyboard.press('Enter');
}

staticTest('is walked through with the arrows', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const heads = [1, 2].map((number) => on(page).tripDay(number).locators.head);
  const hotel = on(page).tripNight(1).locators.hotel;
  await heads[0].focus();
  await page.keyboard.press('ArrowDown');
  await expect(hotel).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(heads[1]).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(heads[1]).toHaveAttribute('aria-expanded', 'true');
  await expect(heads[1]).toBeFocused();
  await expect(on(page).trip.locators.status).toHaveText(
    'Day 2, Hotel at the Gate – Hotel on the Canal, 145 km',
  );
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(heads[1]).toHaveAttribute('aria-expanded', 'false');
  await expect(hotel).toHaveAttribute('aria-expanded', 'true');
});

staticTest('moves and deletes a day, and stays there', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const { trip } = on(page);
  const [first, second] = [1, 2].map((number) => on(page).tripDay(number));
  await first.locators.menuButton.focus();
  await takeEntry(page, first.entry('later'));
  await expect(second.locators.menuButton).toBeFocused();
  await expect(trip.locators.status).toHaveText(message('trip.did.dayMoved', { number: 1 }));

  await takeEntry(page, second.entry('delete'));
  await expect(trip.locators.days).toHaveCount(2);
  await expect(trip.locators.status).toHaveText(message('trip.did.dayDeleted', { number: 2 }));
  // What has taken its place.
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.closest('#trip-days') !== null))
    .toBe(true);
  await page.keyboard.press('Control+z');
  await expect(trip.locators.days).toHaveCount(3);
});

staticTest('moves a stop, and stays there', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const { stopMenu, status } = on(page).trip.locators;
  const day = on(page).tripDay(2);
  await day.do.toggle();
  const menuButton = day.stop('Château du Haut-Barr').getByTestId('trip-stop-menu');
  await menuButton.focus();
  await takeEntry(page, stopMenu.getByRole('button', { name: english['planner.moveDown'] }));
  await expect(day.locators.stops.last()).toContainText('Château du Haut-Barr');
  await expect(menuButton).toBeFocused();
  await expect(status).toHaveText(english['trip.did.stopMoved']);
});

staticTest('steps the rest days, and hears how many', async ({ on, page }) => {
  await openTrip(page, { on, trip: TWELVE_DAYS });
  const { moreRests, fewerRests, restCount } = on(page).tripNight(2).locators;
  await expect(moreRests).toHaveAccessibleName(
    message('trip.moreRestAria', { place: 'Hotel on the Canal' }),
  );
  await moreRests.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(restCount).toHaveText('3 rest days');
  await expect(restCount).toHaveRole('status');
  await expect(moreRests).toBeFocused();
  await fewerRests.focus();
  for (let step = 0; step < 3; step++) await page.keyboard.press('Enter');
  await expect(restCount).toHaveText(english['trip.noRestDay']);
  // The way back is still there, and near.
  await expect(on(page).tripNight(2).locators.hotel).toBeFocused();
  await expect(moreRests).toBeVisible();
});

staticTest('gives the focus back from every dialog', async ({ on, page }) => {
  await openTrip(page, { on, trip: TWELVE_DAYS });
  const { trip } = on(page);
  const day = on(page).tripDay(2);
  await day.do.toggle();
  for (const { opener, dialog } of [
    { opener: day.locators.addStop, dialog: trip.locators.place.root },
    { opener: trip.locators.buttons.date, dialog: trip.locators.dateDialog },
    {
      opener: trip.locators.ideas.first().getByTestId('trip-edit-idea'),
      dialog: trip.locators.idea.root,
    },
    {
      opener: trip.locators.ideas.last().getByTestId('trip-idea-to-day'),
      dialog: trip.locators.choice.root,
    },
  ]) {
    await opener.focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  }
  for (const { entry, dialog } of [
    { entry: day.entry('note'), dialog: trip.locators.dayDialog },
    { entry: day.entry('split'), dialog: trip.locators.choice.root },
  ]) {
    await day.locators.menuButton.focus();
    await takeEntry(page, entry);
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(day.locators.menuButton).toBeFocused();
  }
});

staticTest('goes on to the next hint, then out of the box', async ({ on, page }) => {
  await openTrip(page, { on, trip: TWELVE_DAYS });
  const { hints, title } = on(page).trip.locators;
  await hints.getByRole('button').focus();
  await page.keyboard.press('Enter');
  await expect(hints).toHaveCount(0);
  await expect(title).toBeFocused();
});

for (const { theme, colorScheme } of [
  { theme: 'light', colorScheme: 'light' },
  { theme: 'dark', colorScheme: 'dark' },
] as const) {
  staticTest.describe(`to a screen reader, ${theme}`, () => {
    staticTest.use({ colorScheme });

    staticTest('every part is named and readable', async ({ on, page }) => {
      await openTrip(page, { on, trip: TWELVE_DAYS });
      const { a11y } = on(page);
      const day = on(page).tripDay(10);
      await day.do.toggle();
      await day.do.openRoads();
      await a11y.check('an open day');
      await day.do.openMenu();
      await a11y.check('the menu of a day');
      await page.keyboard.press('Escape');
      await expect(day.locators.menuButton).toBeFocused();
    });

    staticTest('so are a hotel, a question and a notice', async ({ on, page }) => {
      await openTrip(page, { on, trip: TWELVE_DAYS });
      const { a11y, trip } = on(page);
      await on(page).tripNight(2).locators.hotel.click();
      await a11y.check('a hotel');
      await on(page).tripDay(4).do.choose('later');
      await expect(trip.locators.choice.root).toBeVisible();
      await a11y.check('a question');
      await page.keyboard.press('Escape');
      await on(page).tripDay(5).do.choose('skip');
      await a11y.check('a skipped day and its notice');
    });
  });
}
