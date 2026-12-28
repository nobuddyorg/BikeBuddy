import type { Page } from '@playwright/test';
import { expect, json, staticTest } from '../fixtures/api-mocks';
import { placesAnswer, PLACES_UNAVAILABLE } from '../fixtures/api-responses';
import { english, message } from '../fixtures/collection-journeys';
import type { On } from '../fixtures/planner-journeys';
import { accountWith, dayOf, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { TWELVE_DAYS, WEEKEND } from '../fixtures/trips';
import { cardOf } from '../pages/dialog-card';

// Where to sleep: every way of moving a night, what the rider hears of it, and Undo.

staticTest.use({ mockAccount: accountWith(WEEKEND, TWELVE_DAYS) });

const [GATE, CANAL] = WEEKEND.stays;
const FOUND = 'Rüdesheim am Rhein';
const OTHER_FOUND = 'Rüdesheim';

const stayNamed = (trip: { stays: { name: string }[] }, name: string) =>
  trip.stays.find((stay) => stay.name === name);

/** Of the stays where the days of the stored trip end. */
const sleptAt = ({ days, stays }: Pick<typeof WEEKEND, 'days' | 'stays'>) =>
  days.map(({ end }) => stays.find(({ id }) => id === end.stayId)?.name ?? end.kind);

async function searchFor(page: Page, on: On, night: number) {
  const { moveNight } = on(page);
  await moveNight.do.open(night);
  await moveNight.do.searchFor('Rüdesheim');
  await expect(moveNight.locators.places).toHaveCount(2);
}

staticTest(
  'a booked night moves by typing, and Undo takes it back',
  async ({ on, page, collectionApi }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { main, moveNight, trip } = on(page);
    await moveNight.do.open(1);
    await expect(moveNight.locators.title).toHaveText(english['trip.moveNightTitle']);
    await expect(moveNight.locators.now).toHaveText(`Day 1 · Fri 2 Jun · ${GATE.name}`);
    await expect(moveNight.locators.field).toBeFocused();
    await moveNight.do.searchFor('Rüdesheim');

    const place = moveNight.locators.places.filter({ hasText: FOUND });
    await expect(place).toContainText(/Day 1: about [+-]\d+ km · Day 2: about \+\d+ km/);
    await place.click();

    // No question before, but the old booking is not forgotten.
    await expect(moveNight()).toBeHidden();
    await expect(main.locators.toasts).toContainText(/Day 1: about [+-]\d+ km\./);
    await expect(main.locators.toasts).toContainText(english['stay.oldBooking']);
    await expect(trip.locators.nights.first()).toContainText(FOUND);
    await expect
      .poll(() => stayNamed(storedTrip(collectionApi, WEEKEND), GATE.name))
      .toMatchObject({ status: 'toCancel' });

    await main.locators.toastActions.click();
    await expect(trip.locators.nights.first()).toContainText(GATE.name);
    await expect
      .poll(() => stayNamed(storedTrip(collectionApi, WEEKEND), GATE.name))
      .toMatchObject({ status: 'booked' });
  },
);

staticTest(
  'an opened day has where it begins and ends to change, and the days beside it follow',
  async ({ on, page, collectionApi }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { moveNight, trip } = on(page);
    const [first, second, third] = [1, 2, 3].map((number) => on(page).tripDay(number));
    await second.do.toggle();
    await second.locators.moveStart.click();
    await expect(moveNight.locators.now).toHaveText(`Day 1 · Fri 2 Jun · ${GATE.name}`);
    await moveNight.do.searchFor('Rüdesheim');
    await moveNight.locators.places.filter({ hasText: FOUND }).click();
    await expect(second.locators.start).toContainText(FOUND);

    await second.locators.moveEnd.click();
    await expect(moveNight.locators.now).toHaveText(`Day 2 · Sat 3 Jun · ${CANAL.name}`);
    await moveNight.do.searchFor('Rüdesheim');
    await moveNight.locators.places.filter({ hasNotText: FOUND }).click();
    await expect(second.locators.end).toContainText(OTHER_FOUND);
    await third.do.toggle();
    await expect(third.locators.start).toContainText(OTHER_FOUND);
    await expect
      .poll(() => sleptAt(storedTrip(collectionApi, WEEKEND)))
      .toEqual([FOUND, OTHER_FOUND, 'start']);

    // Before the first day there is no night: it is the trip that begins there.
    await first.do.toggle();
    await expect(first.locators.end).toContainText(FOUND);
    await first.locators.moveStart.click();
    await trip.do.findPlace('Rüdesheim');
    await expect(first.locators.start).toContainText(OTHER_FOUND);
    await expect.poll(() => storedTrip(collectionApi, WEEKEND).start.name).toBe(OTHER_FOUND);
  },
);

staticTest('hotels nearby are asked for only on a tap', async ({ on, page, collectionApi }) => {
  const asked: unknown[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/places/lookup')) asked.push(request.postDataJSON());
  });
  await openTrip(page, { on, trip: WEEKEND });
  const { moveNight, trip } = on(page);
  await moveNight.do.open(2);
  expect(asked).toEqual([]);

  await moveNight.locators.buttons.nearby.click();
  await expect(moveNight.locators.places).toHaveCount(3);
  const { lat, lon } = CANAL;
  expect(asked).toEqual([{ stays: true, at: { lat, lon }, language: 'en' }]);

  await moveNight.locators.places.filter({ hasText: 'Hotel at the Mill' }).click();
  await expect(trip.locators.nights.nth(1)).toContainText('Hotel at the Mill');
  await expect
    .poll(() => stayNamed(storedTrip(collectionApi, WEEKEND), 'Hotel at the Mill'))
    .toMatchObject({ status: 'idea', phone: expect.any(String), website: expect.any(String) });
});

staticTest('a night is pushed along the route', async ({ on, page, collectionApi }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const { moveNight } = on(page);
  const { buttons, pushValue, range } = moveNight.locators;
  await moveNight.do.open(1);
  await buttons.push.click();
  await expect(range).toBeFocused();
  await expect(buttons.sleepHere).toBeDisabled();
  const before = await pushValue.textContent();

  await range.press('ArrowRight');
  await expect(pushValue).not.toHaveText(before ?? '');
  await expect(range).toHaveAttribute('aria-valuetext', /Day 1: \d+ km, day 2: \d+ km/);
  await moveNight.do.pushTo(150);
  await expect(pushValue).toContainText('Day 1: 150 km');
  await buttons.sleepHere.click();

  await expect(moveNight()).toBeHidden();
  await expect
    .poll(() => {
      const { days, stays } = storedTrip(collectionApi, WEEKEND);
      const stay = stays.find(({ id }) => id === days[0].end.stayId);
      return stay && [stay.id === GATE.id, stay.lat === GATE.lat];
    })
    .toEqual([false, false]);
});

staticTest(
  'a night that was pushed is named after what is there, as one step for Undo',
  async ({ on, page }) => {
    await page.route('**/api/v1/places/lookup', (route) =>
      json(route, {
        body: {
          places: [{ name: 'Weiler', detail: 'Alsace', lat: 49, lon: 7.9, kind: 'village' }],
        },
      }),
    );
    await openTrip(page, { on, trip: WEEKEND });
    const { moveNight, trip } = on(page);
    await moveNight.do.open(1);
    await moveNight.locators.buttons.push.click();
    await moveNight.do.pushTo(150);
    await moveNight.locators.buttons.sleepHere.click();
    await expect(trip.locators.nights.first()).toContainText('Weiler');

    await trip.locators.buttons.undo.click();
    await expect(trip.locators.nights.first()).toContainText(GATE.name);
    await expect(trip.locators.buttons.undo).toBeDisabled();
  },
);

staticTest.describe('several nights at one hotel', () => {
  for (const { choice, expected } of [
    { choice: 'All 3 nights', expected: [FOUND, FOUND, FOUND] },
    { choice: english['stay.thisNight'], expected: [FOUND, CANAL.name, CANAL.name] },
  ]) {
    staticTest(`move as asked: ${choice}`, async ({ on, page, collectionApi }) => {
      await openTrip(page, { on, trip: TWELVE_DAYS });
      await searchFor(page, on, 2);
      const { moveNight } = on(page);
      await moveNight.locators.places.filter({ hasText: FOUND }).click();
      await expect(moveNight.locators.whichNights).toContainText(english['stay.whichNights']);
      await moveNight.locators.whichNights.getByRole('button', { name: choice }).click();
      await expect(moveNight()).toBeHidden();
      await expect
        .poll(() => sleptAt(storedTrip(collectionApi, TWELVE_DAYS)).slice(1, 4))
        .toEqual(expected);
    });
  }

  staticTest('stay where they are without an answer', async ({ on, page }) => {
    await openTrip(page, { on, trip: TWELVE_DAYS });
    await searchFor(page, on, 2);
    const { moveNight, trip } = on(page);
    await moveNight.locators.places.first().click();
    await expect(moveNight.locators.whichNights).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(moveNight.locators.whichNights).toBeHidden();
    await expect(moveNight.locators.places).toHaveCount(2);
    await expect(trip.locators.buttons.undo).toBeDisabled();
  });
});

staticTest(
  'an open night gets a hotel, and can be left open again',
  async ({ on, page, collectionApi }) => {
    await openTrip(page, { on, trip: TWELVE_DAYS });
    const { moveNight, trip } = on(page);
    const night = trip.locators.nights.nth(4);
    await expect(night).toContainText(english['trip.openNight']);
    await searchFor(page, on, 5);
    await expect(moveNight.locators.title).toHaveText(english['trip.openNight']);
    await expect(moveNight.locators.buttons.leaveOpen).toBeHidden();
    await expect(moveNight.locators.buttons.push).toBeHidden();
    await moveNight.locators.places.filter({ hasText: FOUND }).click();
    await expect(night).toContainText(FOUND);

    await moveNight.do.open(5);
    await moveNight.locators.buttons.leaveOpen.click();
    await expect(night).toContainText(english['trip.openNight']);
    await expect
      .poll(() => dayOf(storedTrip(collectionApi, TWELVE_DAYS), 7).end)
      .toEqual({ kind: 'open' });
  },
);

staticTest('a dialog that is closed changes nothing', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  await searchFor(page, on, 1);
  await on(page).moveNight.do.close();
  await expect(on(page).trip.locators.nights.first()).toContainText(GATE.name);
  await expect(on(page).trip.locators.buttons.undo).toBeDisabled();
});

staticTest(
  'nothing found does not send the rider to a map that is covered',
  async ({ on, page }) => {
    await page.route('**/api/v1/places/lookup', (route) => json(route, { body: placesAnswer([]) }));
    await openTrip(page, { on, trip: WEEKEND });
    const { moveNight } = on(page);
    await moveNight.do.open(1);
    await moveNight.do.searchFor('Rüdeshiem');
    await expect(moveNight.locators.searchStatus).toHaveText(english['planner.searchNoneHere']);
  },
);

staticTest.describe('without an answer from the search', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of 503/] } });

  staticTest('says so, and leaves the night as it is', async ({ on, page }) => {
    await page.route('**/api/v1/places/lookup', (route) =>
      json(route, { status: 503, body: PLACES_UNAVAILABLE }),
    );
    await openTrip(page, { on, trip: WEEKEND });
    const { moveNight, trip } = on(page);
    await moveNight.do.open(1);
    await moveNight.do.searchFor('Rüdesheim');
    await expect(moveNight.locators.searchStatus).toHaveText(message('errors.placesUnavailable'));
    await moveNight.locators.buttons.nearby.click();
    await expect(moveNight.locators.status).toHaveText(message('errors.placesUnavailable'));
    await expect(moveNight.locators.searchStatus).toHaveText('');
    await expect(moveNight.locators.places).toHaveCount(0);
    await expect(trip.locators.nights.first()).toContainText(GATE.name);
  });
});

staticTest('a night moves with the keyboard only', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const { moveNight, trip, tripNight } = on(page);
  const { hotel, move: opener } = tripNight(1).locators;
  await hotel.focus();
  await page.keyboard.press('Enter');
  await opener.focus();
  await page.keyboard.press('Enter');
  await expect(moveNight.locators.field).toBeFocused();
  await page.keyboard.type('Rüdesheim');
  await page.keyboard.press('Enter');
  await expect(moveNight.locators.places).toHaveCount(2);
  // Over the button of the search.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(moveNight.locators.places.first()).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(trip.locators.nights.first()).toContainText(FOUND);
  await expect(opener).toBeFocused();
});

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: { width: 320, height: 640 } });

  staticTest('every way fits, and is accessible', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    await searchFor(page, on, 1);
    const { a11y, moveNight } = on(page);
    await a11y.check('places for a night');
    await moveNight.locators.buttons.nearby.click();
    await expect(moveNight.locators.places).toHaveCount(3);
    await a11y.check('hotels nearby');
    await moveNight.locators.buttons.push.click();
    await expect(moveNight.locators.range).toBeVisible();
    await a11y.check('a night along the route');
    const { scrollWidth, clientWidth } = await cardOf(moveNight()).evaluate((modal) => ({
      scrollWidth: modal.scrollWidth,
      clientWidth: modal.clientWidth,
    }));
    expect(scrollWidth).toBe(clientWidth);
  });
});
