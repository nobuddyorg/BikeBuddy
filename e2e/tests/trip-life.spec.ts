import { expect, staticTest } from '../fixtures/api-mocks';
import { english } from '../fixtures/collection-journeys';
import { ENGLISH_ANSWER, answerPlacesOf } from '../fixtures/itineraries';
import { accountWith, openTrip } from '../fixtures/trip-journeys';
import { OVER, WEEKEND } from '../fixtures/trips';

// What only shows once all parts of a trip work together: a trip made in one place goes on in the next.

const FOUR_PLACES = {
  text: '',
  places: {
    Trier: [['Trier', 49.7596, 6.6439]],
    Colmar: [['Colmar', 48.0794, 7.3585]],
    Todtnau: [['Todtnau', 47.8285, 7.9444]],
    Sonne: [['Gasthof Sonne', 48.11, 7.3]],
  } as (typeof ENGLISH_ANSWER)['places'],
};

staticTest.describe('without any trip', () => {
  staticTest.use({ mockAccount: accountWith() });

  staticTest(
    'two places become a trip, and its end a night',
    async ({ collectionApi, on, page }) => {
      const stored = () => collectionApi.storedTrips()[0];
      await answerPlacesOf(page, FOUR_PLACES);
      await page.goto('/');
      const { moveNight, places, tabs, trip, tripExport, tripImport, tripNight, trips } = on(page);
      await tabs.do.showPlanned();
      await tripImport.do.open();
      await tripImport.do.pickPlace('Trier');
      await tripImport.do.pickPlace('Colmar');
      await expect(trip.locators.title).toHaveText('Trier – Colmar');
      // Where a trip ends, nobody needs a bed.
      await expect(trip.locators.nights).toHaveCount(0);

      await trip.do.addDay();
      await moveNight.do.searchFor('Todtnau');
      await moveNight.locators.places.first().click();
      await expect(trip.locators.nights).toHaveText([/Colmar/, /Todtnau/]);
      await expect
        .poll(() => stored().stays.map(({ name }) => name))
        .toEqual(['Colmar', 'Todtnau']);

      await tripNight(1).locators.hotel.click();
      for (const restDays of [1, 2, 3]) {
        await tripNight(1).locators.moreRests.click();
        await expect(tripNight(1).locators.restCount).toContainText(String(restDays));
      }
      await expect.poll(() => stored().days.length).toBe(5);
      await trip.do.undo();
      await expect.poll(() => stored().days.length).toBe(2);

      await tripExport.do.copyTrip();
      await expect(trip.locators.title).toHaveText('Copy of Trier – Colmar');
      await trip.do.delete();
      await places.do.showCollections();
      await expect(trips.row('Copy of Trier – Colmar')).toBeHidden();
      await expect(trips.row('Trier – Colmar')).toBeVisible();
    },
  );

  staticTest('the nights of an answer of an AI are booked and moved', async ({ on, page }) => {
    await answerPlacesOf(page, {
      ...ENGLISH_ANSWER,
      places: { ...ENGLISH_ANSWER.places, ...FOUR_PLACES.places },
    });
    await page.goto('/');
    const { moveNight, stay, tabs, trip, tripImport, tripNight } = on(page);
    await tabs.do.showPlanned();
    await tripImport.do.open();
    await tripImport.locators.buttons.fromText.click();
    await tripImport.text.read(ENGLISH_ANSWER.text);
    await expect(tripImport.text.locators.checkedDays).toHaveCount(6);
    await tripImport.text.locators.create.click();
    await expect(trip.locators.days).toHaveCount(6);

    // Two nights, as the text has a day of rest there.
    await expect(tripNight(2)()).toContainText('2 nights');
    await stay.do.open(1);
    await stay.locators.status.selectOption('booked');
    await stay.do.save();
    await expect(tripNight(1)()).toContainText(english['stay.booked']);
    await moveNight.do.open(1);
    await moveNight.do.searchFor('Sonne');
    await moveNight.locators.places.first().click();
    await expect(tripNight(1)()).toContainText('Gasthof Sonne');
    await expect(trip.locators.toCancel).toHaveCount(1);
  });
});

staticTest.describe('the picture to share', () => {
  staticTest.use({ mockAccount: accountWith(WEEKEND, OVER) });

  staticTest('says that a trip is planned, and hides only home', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { a11y, modal, tripExport } = on(page);
    const { share } = modal;
    await tripExport.do.openPicture();

    await expect(share.locators.preview).toHaveAccessibleName(
      /^Preview, Vosges weekend, Planned route, Days 3, Distance \d+ km$/,
    );
    await expect(share.locators.hideHome).toBeChecked();
    await a11y.check('the picture of a trip');
    const hidden = await share.picture.content();
    await share.do.showHome();
    await expect.poll(() => share.picture.content()).not.toBe(hidden);
  });

  staticTest('has the dates of a trip that is over', async ({ on, page }) => {
    await page.goto('/');
    await on(page).trips.do.open(OVER.name);
    await expect(on(page).trip.locators.days).toHaveCount(OVER.days.length);
    await on(page).tripExport.do.openPicture();

    await expect(on(page).modal.share.locators.preview).toHaveAccessibleName(/20\d\d, Days \d/);
  });

  staticTest('lies on the map, not on the bare ground', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { modal, tripExport } = on(page);
    const { share } = modal;
    await tripExport.do.openPicture();
    await expect(share.locators.preview).toHaveAccessibleName(/Days 3/);

    // The grid of the map and the roads already ridden, over the plain ground (#842).
    await expect.poll(() => share.picture.mapGround()).toBeGreaterThan(500);
  });
});
