import { expect, staticTest } from '../fixtures/api-mocks';
import { english, message } from '../fixtures/collection-journeys';
import { accountWith, dayOf, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { TWELVE_DAYS, WEEKEND } from '../fixtures/trips';
import { boxOf } from '../geometry';

// What can be done with a whole day, or with a stop between the days: each from its menu, moving also by
// dragging.

/** The stops of all days, one text a day. */
const stopsOf = ({ days }: { days: { stops: { name: string }[] }[] }) =>
  days.map(({ stops }) => stops.map(({ name }) => name).join(', '));

const [FIRST, SECOND, THIRD] = stopsOf(WEEKEND);

staticTest.describe('a weekend', () => {
  staticTest.use({ mockAccount: accountWith(WEEKEND) });

  staticTest.beforeEach(({ on, page }) => openTrip(page, { on, trip: WEEKEND }));

  staticTest('moves a day from its menu and by dragging', async ({ collectionApi, on, page }) => {
    const stored = () => stopsOf(storedTrip(collectionApi, WEEKEND));
    await on(page).tripDay(1).do.openMenu();
    // The first cannot go up.
    await expect(on(page).tripDay(1).entry('earlier')).toBeHidden();
    await page.keyboard.press('Escape');
    await on(page).tripDay(1).do.choose('later');
    await expect.poll(stored).toEqual([SECOND, FIRST, THIRD]);

    await on(page).tripDay(1).do.dragTo(on(page).tripDay(2)());
    await expect.poll(stored).toEqual([FIRST, SECOND, THIRD]);
    await expect(on(page).trip.locators.status).toHaveText(
      message('trip.did.dayMoved', { number: 1 }),
    );
  });

  staticTest('moves a stop within its day and to another', async ({ collectionApi, on, page }) => {
    const stored = () => stopsOf(storedTrip(collectionApi, WEEKEND));
    const second = on(page).tripDay(2);
    await second.do.toggle();
    await second.do.dragStop({ name: 'Mont Sainte-Odile', to: 'Château du Haut-Barr' });
    await expect.poll(stored).toEqual([FIRST, 'Mont Sainte-Odile, Château du Haut-Barr', THIRD]);
    await second.do.chooseForStop('Mont Sainte-Odile', 'later');
    await expect.poll(stored).toEqual([FIRST, SECOND, THIRD]);

    await second.do.chooseForStop('Château du Haut-Barr', 'to-day');
    await on(page).trip.do.choose('Day 1');
    await expect(on(page).tripDay(1).stop('Château du Haut-Barr')).toBeVisible();
    await expect
      .poll(stored)
      .toEqual([`${FIRST}, Château du Haut-Barr`, 'Mont Sainte-Odile', THIRD]);

    await on(page).tripDay(1).do.chooseForStop('Bad Dürkheim', 'to-ideas');
    await expect(on(page).trip.locators.ideas).toHaveText([/Bad Dürkheim/]);
    await on(page).tripDay(1).do.chooseForStop('Château du Haut-Barr', 'remove');
    await expect.poll(stored).toEqual(['', 'Mont Sainte-Odile', THIRD]);
  });

  staticTest('splits a day, and joins it again', async ({ on, page }) => {
    const { trip } = on(page);
    await on(page).tripDay(2).do.choose('split');
    await expect(trip.locators.choice.answers).toHaveText([/^Halfway/, ...SECOND.split(', ')]);
    await trip.do.choose('Mont Sainte-Odile');
    await expect(trip.locators.days).toHaveCount(4);
    await expect(on(page).tripDay(2).locators.head).toContainText('Mont Sainte-Odile');

    await on(page).tripDay(2).do.choose('join');
    await expect(trip.locators.days).toHaveCount(3);
    // Half of what, is known with the route only.
    await expect(on(page).tripDay(2).locators.head).not.toContainText('about');
    await on(page).tripDay(2).do.choose('split');
    await trip.do.choose('Halfway');
    await expect(trip.locators.days).toHaveCount(4);
  });

  staticTest('copies, turns and adds a day', async ({ collectionApi, on, page }) => {
    const { trip } = on(page);
    await on(page).tripDay(2).do.choose('reverse');
    await expect
      .poll(() => stopsOf(storedTrip(collectionApi, WEEKEND))[1])
      .toBe('Mont Sainte-Odile, Château du Haut-Barr');

    await on(page).tripDay(2).do.choose('duplicate');
    await expect(trip.locators.days).toHaveCount(4);
    await on(page).tripDay(1).do.choose('loop');
    await expect(trip.locators.days).toHaveCount(5);
    await expect(on(page).tripDay(2).locators.addStop).toBeVisible();
  });

  staticTest('skips a day, which can come back or go', async ({ on, page }) => {
    const { trip } = on(page);
    const { days, figures } = trip.locators;
    await on(page).tripDay(2).do.choose('skip');
    await expect(figures).toContainText('2 days');
    await expect(days).toHaveCount(3);
    const skipped = on(page).tripDay(2);
    await expect(skipped()).toContainText(english['trip.skipped']);
    await skipped.do.choose('restore');
    await expect(figures).toContainText('3 days');

    await on(page).tripDay(2).do.choose('delete');
    await expect(days).toHaveCount(2);
    await on(page).tripDay(2).do.choose('delete');
    // The last one stays.
    await on(page).tripDay(1).do.openMenu();
    await expect(on(page).tripDay(1).entry('delete')).toBeHidden();
  });

  staticTest('makes it a transfer day, or an optional one', async ({ collectionApi, on, page }) => {
    const day = on(page).tripDay(1);
    await day.do.choose('transfer');
    await day.do.choose('optional');
    await expect(day.locators.head).toContainText(english['trip.transferDay']);
    await expect(day.locators.head).toContainText(english['trip.optionalDay']);
    await day.do.openMenu();
    await expect(on(page).trip.locators.dayMenu.getByRole('button', { pressed: true })).toHaveCount(
      2,
    );
    await page.keyboard.press('Escape');
    await day.do.choose('optional');
    await expect
      .poll(() => dayOf(storedTrip(collectionApi, WEEKEND), 1))
      .toMatchObject({ transfer: true });
    await expect(day.locators.head).not.toContainText(english['trip.optionalDay']);
  });

  staticTest('takes a day away as a file and as a plan', async ({ on, page, planApi }) => {
    const { main, places, plans, tabs, trip } = on(page);
    const downloaded = page.waitForEvent('download');
    await on(page).tripDay(2).do.choose('gpx');
    expect((await downloaded).suggestedFilename()).toBe('Vosges_weekend_Day_2.gpx');

    await on(page).tripDay(2).do.choose('to-plans');
    await expect(main.locators.toasts).toHaveText([
      new RegExp(message('trip.dayInPlans', { number: 2 })),
    ]);
    expect(planApi.stored()).toHaveLength(1);
    await trip.do.close();
    await places.do.showTours();
    await tabs.do.showPlanned();
    await expect(plans.row('Hotel at the Gate – Hotel on the Canal')).toBeVisible();
  });

  staticTest('turns the whole trip', async ({ collectionApi, on, page }) => {
    await on(page).trip.do.reverse();
    await expect
      .poll(() => stopsOf(storedTrip(collectionApi, WEEKEND)))
      .toEqual([THIRD, 'Mont Sainte-Odile, Château du Haut-Barr', FIRST]);
  });
});

staticTest.describe('a loop from a hotel', () => {
  staticTest.use({ mockAccount: accountWith(TWELVE_DAYS) });

  staticTest.beforeEach(({ on, page }) => openTrip(page, { on, trip: TWELVE_DAYS }));

  staticTest('asks what becomes of it elsewhere', async ({ on, page }) => {
    const { trip } = on(page);
    const { choice, days, ideas } = trip.locators;
    await on(page).tripDay(4).do.choose('later');
    await expect(choice.title).toHaveText(message('trip.moveOutTitle', { number: 4 }));
    await page.keyboard.press('Escape');
    await expect(on(page).tripDay(4)()).toContainText('The big loop');

    await on(page).tripDay(4).do.choose('later');
    await trip.do.choose(english['trip.moveOutLoop']);
    await expect(on(page).tripDay(5)()).toContainText('The big loop');
    await expect(days).toHaveCount(12);

    await on(page).trip.do.undo();
    await on(page).tripDay(4).do.dragTo(on(page).tripDay(6)());
    await trip.do.choose(english['trip.moveOutIdeas']);
    await expect(days).toHaveCount(11);
    await expect(ideas).toHaveCount(3);
  });

  staticTest('moves with the other nights at its hotel', async ({ collectionApi, on, page }) => {
    await on(page).tripDay(2).do.choose('earlier');
    await expect
      .poll(() =>
        storedTrip(collectionApi, TWELVE_DAYS)
          .days.map(({ id }) => id)
          .slice(0, 4),
      )
      .toEqual([2, 3, 4, 1].map((number) => dayOf(TWELVE_DAYS, number).id));
  });
});

staticTest.describe('the menu of a day in a window that is high enough for neither side', () => {
  staticTest.use({
    mockAccount: accountWith(TWELVE_DAYS),
    viewport: { width: 1440, height: 900 },
  });

  staticTest.beforeEach(({ on, page }) => openTrip(page, { on, trip: TWELVE_DAYS }));

  staticTest('leaves its button free for a double click', async ({ on, page }) => {
    const { buttons, dayMenu } = on(page).trip.locators;
    const { menuButton } = on(page).tripDay(2).locators;
    await menuButton.click();
    await expect(dayMenu).toBeInViewport({ ratio: 1 });
    const [button, menu] = [await boxOf(menuButton), await boxOf(dayMenu)];
    expect(menu.x).toBeGreaterThan(button.x + button.width);
    await page.keyboard.press('Escape');

    await menuButton.dblclick();
    await expect(buttons.undo).toBeDisabled();
  });

  staticTest('closes when the wheel moves the days', async ({ on, page }) => {
    const { dayMenu } = on(page).trip.locators;
    await on(page).tripDay(2).do.openMenu();
    await dayMenu.hover();
    await page.mouse.wheel(0, 100);
    await expect(dayMenu).toBeVisible();
    await on(page).tripDay(4)().hover();
    await page.mouse.wheel(0, 100);
    await expect(dayMenu).toBeHidden();
  });
});

staticTest.describe('on a wide screen', () => {
  staticTest.use({
    mockAccount: accountWith(TWELVE_DAYS),
    viewport: { width: 1920, height: 1080 },
  });

  staticTest.beforeEach(({ on, page }) => openTrip(page, { on, trip: TWELVE_DAYS }));

  staticTest(
    'a night stands beside its day, and what is opened has all of it',
    async ({ on, page }) => {
      const { a11y, trip, tripDay, tripNight } = on(page);
      const [day, night] = [await boxOf(tripDay(1)()), await boxOf(tripNight(1)())];
      expect(night.y).toBe(day.y);
      expect(night.x).toBe(day.x + day.width);
      await expect(tripDay(10)()).toBeInViewport();
      await a11y.check('days and nights beside each other');

      await tripDay(1).do.toggle();
      const { width } = await boxOf(trip.locators.dayList);
      await expect.poll(async () => (await boxOf(tripDay(1)())).width).toBe(width);
      expect((await boxOf(tripNight(1)())).width).toBe(width);

      await page.setViewportSize({ width: 1440, height: 900 });
      await expect.poll(async () => (await boxOf(trip())).width).toBe(420);
    },
  );

  staticTest('a double click on a night opens no day in its place', async ({ on, page }) => {
    const { tripDay, tripNight } = on(page);

    await tripNight(2).locators.hotel.dblclick();

    await expect(tripNight(2).locators.move).toBeVisible();
    await expect(tripDay(2).locators.addStop).toBeHidden();
  });

  staticTest('a day is dragged with its night', async ({ collectionApi, on, page }) => {
    await on(page).tripDay(5).do.dragTo(on(page).tripDay(2)());
    await expect
      .poll(() => storedTrip(collectionApi, TWELVE_DAYS).days[1].id)
      .toBe(dayOf(TWELVE_DAYS, 5).id);
  });
});

staticTest.describe('a day opened with the mouse', () => {
  staticTest.use({ mockAccount: accountWith(TWELVE_DAYS) });

  staticTest('can be read under the pointer, and so can its choice', async ({ on, page }) => {
    await openTrip(page, { on, trip: TWELVE_DAYS });
    const { a11y, trip } = on(page);
    await on(page).tripDay(2).do.toggle();
    await on(page).tripDay(2).locators.head.hover();
    await expect(on(page).tripDay(2).locators.addStop).toBeVisible();
    await a11y.check('an opened day under the pointer');

    await trip.locators.ideas.last().getByTestId('trip-idea-to-day').click();
    await trip.locators.choice.answers.nth(1).hover();
    await a11y.check('an answer under the pointer');
  });

  staticTest('begins with its first known place after an open night', async ({ on, page }) => {
    await openTrip(page, { on, trip: TWELVE_DAYS });
    const day = on(page).tripDay(8);
    await day.do.toggle();
    await expect(day.locators.departAt).toHaveValue('09:00');
    await expect(day()).toContainText('Hotel Neuchâtel');
    // The time would stand there without a place.
    await expect(day()).not.toContainText('09:00');
  });
});
