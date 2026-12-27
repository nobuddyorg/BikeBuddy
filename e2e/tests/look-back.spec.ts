import { expect, staticTest } from '../fixtures/api-mocks';
import { message } from '../fixtures/collection-journeys';
import {
  gpxOf,
  lookBackAccount,
  PACED_TRIP,
  pacedAccount,
  RIDDEN_AND_PLANNED,
  RIDDEN_TRIP,
  RIDE_BY_THE_WINE,
  RIDE_FILES,
  RIDE_OUT,
  WRITTEN,
} from '../fixtures/look-back-journeys';
import { storedTrip } from '../fixtures/trip-journeys';

staticTest.use({ mockAccount: lookBackAccount(), viewport: { width: 1280, height: 900 } });

const TRIP_ADDRESS = `#/collection/${RIDDEN_TRIP.id}`;
const isLookBack = ({ hash }: URL) => hash === `${TRIP_ADDRESS}/look-back`;
const isDay = ({ hash }: URL) => hash.startsWith(`${TRIP_ADDRESS}/day/`);

staticTest(
  'a trip that is over opens on what was ridden, with its plan one tap away',
  async ({ collectionApi, on, page }) => {
    await page.goto('/');
    const { a11y, lookBack, map, modal, trip, trips } = on(page);
    const { buttons, days, figures, rests } = lookBack.locators;
    await trips.do.open(RIDDEN_TRIP.name);
    await expect(days).toHaveText([/^1Frankfurt.*171 km/, /Canal.*143 km/, /322 km · planned$/]);
    await expect(page).toHaveURL(isLookBack);
    await expect(rests).toHaveText([/Sun,? 8 Jun · 1 rest day/]);
    // The sums of the two rides; the way home is only planned.
    await expect(figures).toHaveText(/2 days.*314 km.*3,130 m/s);
    await expect(lookBack.day('Frankfurt – Hotel at the Gate').written).toHaveText(WRITTEN);
    await expect(buttons.show).toHaveAttribute('aria-pressed', 'true');
    await expect(trip.locators.days.first()).toBeHidden();
    await expect(map()).toHaveAttribute('data-lines', '3');
    await a11y.check('a trip looked back on');

    const wineDay = lookBack.day('Hotel at the Gate – Hotel on the Canal');
    await wineDay().click();
    await expect(map()).toHaveAttribute('data-selected-line', RIDDEN_TRIP.days[1].id);
    await expect(page).toHaveURL(isLookBack);
    await wineDay.write.click();
    await expect(wineDay.field.text).toBeFocused();
    await page.keyboard.type('Along the vines.');
    await a11y.check('the text of a day being written in its place');
    // Escape closes the field alone, and what was typed is there again.
    await page.keyboard.press('Escape');
    await expect(wineDay.field.text).toBeHidden();
    await expect(wineDay.write).toBeFocused();
    await expect(wineDay()).toHaveAttribute('aria-pressed', 'true');
    await wineDay.write.click();
    await expect(wineDay.field.text).toHaveValue('Along the vines.');
    await wineDay.field.save.click();
    await expect(wineDay.written).toHaveText('Along the vines.');
    await wineDay.write.click();
    await wineDay.field.text.fill('Not this.');
    await wineDay.field.cancel.click();
    await expect(wineDay.written).toHaveText('Along the vines.');
    await expect
      .poll(() => storedTrip(collectionApi, RIDDEN_TRIP).days[1].note)
      .toBe('Along the vines.');

    const { counter } = modal.lightbox.locators;
    await expect(lookBack.day('Frankfurt').pictures).toHaveCount(4);
    // It leads on through all photos of the trip.
    await wineDay.pictures.click();
    await expect(counter).toHaveText('5 of 5');
    await page.keyboard.press('Escape');
    await expect(wineDay.pictures).toBeFocused();

    await lookBack.do.showPlan();
    await expect(trip.locators.days).toHaveCount(RIDDEN_TRIP.days.length);
    await expect(lookBack()).toBeHidden();
    await expect(page).toHaveURL(isDay);
    // An address names what it opens, also of a trip that is over.
    await page.reload();
    await expect(trip.locators.days).toHaveCount(RIDDEN_TRIP.days.length);
    await expect(lookBack()).toBeHidden();
    await lookBack.do.show();
    await buttons.slideShow.click();
    await expect(counter).toHaveText('1 of 5');
    await expect(modal.lightbox.locators.buttons.delete).toBeHidden();
    // A tap goes on, and so does the key.
    await modal.lightbox.locators.image.click();
    await page.keyboard.press('ArrowRight');
    await expect(modal.lightbox.locators.counter).toHaveText('3 of 5');
    await page.keyboard.press('Escape');
    await expect(lookBack()).toBeVisible();
    // The day of the address is still marked: an Escape lets go of it before one closes the trip.
    await expect(map()).toHaveAttribute('data-selected-line', RIDDEN_TRIP.days[1].id);
    await page.keyboard.press('Escape');
    await expect(map()).not.toHaveAttribute('data-selected-line', /./);
    await expect(lookBack()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trip()).toBeHidden();
  },
);

staticTest(
  'a collection has the same actions, and replays only what was ridden',
  async ({ on, page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const { a11y, collection, collections, lookBack, map } = on(page);
    const { buttons, replay } = lookBack.locators;
    await collections.do.open(RIDDEN_AND_PLANNED.name);
    await expect(collection.locators.tours).toHaveCount(3);
    await expect(buttons.slideShow).toHaveAccessibleName(
      message('slides.aria', { name: RIDDEN_AND_PLANNED.name }),
    );
    await a11y.check('a collection with rides and a planned route');

    await buttons.replay.click();
    await expect(replay.play).toBeFocused();
    await expect(replay.text).toHaveText(/^Tour 1 of 3 · Out over the hills · 171 km$/);
    await expect(map()).toHaveAttribute('data-replayed', RIDE_OUT.id);
    await a11y.check('a replay over the map of a phone');
    await replay.place.press('PageUp');
    await expect(replay.text).toHaveText(/^Tour 2 of 3/);
    // Behind the enlarged map.
    await expect(collection.locators.tours.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await replay.place.press('PageUp');
    await expect(replay.text).toHaveText('That was it: 314 km');
    // The map was enlarged for it, and goes back with it.
    await page.goBack();
    await expect(replay.root).toBeHidden();
    await expect(buttons.replay).toBeFocused();
    await expect(collection.locators.tours.first()).toBeVisible();
    await expect(collection.locators.tours.nth(1)).toHaveAttribute('aria-pressed', 'false');
  },
);

staticTest.describe('with a storage that refuses the files at first', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of 403.*gpx-files/] } });

  staticTest('records and heights lead to their day', async ({ on, page }) => {
    let isStorageUp = false;
    await page.route(`${RIDE_FILES}*`, (route) => {
      const ride = [RIDE_OUT, RIDE_BY_THE_WINE].find(
        ({ gpxFileUrl }) => gpxFileUrl === route.request().url(),
      );
      return route.fulfill({
        status: isStorageUp ? 200 : 403,
        headers: { 'access-control-allow-origin': '*' },
        body: isStorageUp && ride ? gpxOf(ride) : '',
      });
    });
    await page.goto('/');
    const { a11y, lookBack, map, trips } = on(page);
    const { days, heights, records } = lookBack.locators;
    const [outDay, wineDay] = RIDDEN_TRIP.days;
    await trips.do.open(RIDDEN_TRIP.name);
    await expect(records).toHaveText([
      /^Longest day 171 km/,
      /^Highest point 1,012 m/,
      /^Most climbing 1,890 m/,
      /^Most bends \d+° of turning per km/,
      /^Fastest average 53.4 km\/h/,
    ]);
    await heights.root.scrollIntoViewIfNeeded();
    await expect(heights.status).toHaveText(message('lookBack.loadError'));
    await expect(heights.bands).toHaveCount(0);
    await expect(heights.chart).toBeHidden();

    // Coming back to the box asks again.
    isStorageUp = true;
    await days.first().scrollIntoViewIfNeeded();
    await expect(heights.root).not.toBeInViewport();
    await heights.root.scrollIntoViewIfNeeded();
    await expect(heights.bands).toHaveCount(2);
    await expect(heights.status).toBeEmpty();
    await expect(heights.text).toHaveText('Between 150 m and 1,012 m');
    await a11y.check('records and heights of a trip');
    // No backgrounds there to tell a button by.
    await page.emulateMedia({ forcedColors: 'active' });
    await expect(records.first()).toHaveCSS('border-top-style', 'solid');
    await page.emulateMedia({ forcedColors: 'none' });

    await heights.bands.first().click();
    await expect(map()).toHaveAttribute('data-selected-line', outDay.id);
    await expect(heights.text).toHaveText(
      'Frankfurt – Hotel at the Gate · Between 150 m and 610 m',
    );
    await records.nth(1).click();
    await expect(map()).toHaveAttribute('data-selected-line', wineDay.id);
    await expect(heights.bands.nth(1)).toHaveAttribute('aria-pressed', 'true');
    // A second tap lets go.
    await heights.bands.nth(1).click();
    await expect(map()).not.toHaveAttribute('data-selected-line', /./);
    await expect(heights.text).toHaveText('Between 150 m and 1,012 m');
  });
});

staticTest.describe('a rider who takes longer than planned', () => {
  staticTest.use({ mockAccount: pacedAccount() });

  staticTest(
    'is offered longer breaks, and plans with them',
    async ({ collectionApi, on, page }) => {
      await page.goto('/');
      const { a11y, trip, tripDay, trips } = on(page);
      await trips.do.open(PACED_TRIP.name);
      await tripDay(1).do.toggle();
      await tripDay(1).do.openRoads();
      await expect(tripDay(1).locators.breaks).toBeVisible();
      // What is ridden needs no other plan.
      await expect(tripDay(1).locators.pace.root).toBeHidden();

      const day = tripDay(6);
      await day.do.toggle();
      await day.do.openRoads();
      await expect(day.locators.pace.root).toContainText(
        'You usually need 7% longer than planned.',
      );
      await expect(day.locators.pace.root).toContainText('From 5 days');
      await a11y.check('the usual pace beside the breaks of a day');
      expect(storedTrip(collectionApi, PACED_TRIP).days[5].breakMinutes).toBeUndefined();
      await day.locators.pace.apply.click();
      await expect(day.locators.breaks).toHaveValue('30');
      await expect(day.locators.pace.root).toBeHidden();
      await expect.poll(() => storedTrip(collectionApi, PACED_TRIP).days[5].breakMinutes).toBe(30);
      await trip.do.undo();
      await expect(day.locators.pace.root).toBeVisible();
    },
  );
});
