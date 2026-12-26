import type { Page } from '@playwright/test';
import { gpxFile, northFrom } from '../fixtures/gpx-files';
import { answerPlacesOf } from '../fixtures/itineraries';
import { messagesIn, type On } from '../fixtures/planner-journeys';
import { AFTER_UNDO_WINDOW, expect, fullstackTest } from './fullstack-test';
import { devUserDayRoutes, devUserTrips } from './store';

// One journey per way a trip reaches the store or leaves it; the screens' own rules are static specs.
// Roads and places are stand-ins (fullstack-test.ts), a line of the rider's own goes through the host.

const english = messagesIn('en');

const PLACES = {
  Trier: [['Trier', 49.7596, 6.6439]],
  Colmar: [['Colmar', 48.0794, 7.3585]],
  Todtnau: [['Todtnau', 47.8285, 7.9444]],
  Sonne: [['Gasthof Sonne', 48.11, 7.3]],
} satisfies Record<string, [string, number, number][]>;
const TRIP = 'Trier – Colmar';
const LINE = northFrom([47, 8], 40);

const storedTrip = async () => {
  const [trip, ...others] = await devUserTrips();
  expect(others).toEqual([]);
  return trip;
};
/** Where the days end, by the hotels that are stored. */
const storedNights = async () => {
  const { days, stays } = await storedTrip();
  return days.map(({ end }) => stays.find(({ id }) => id === end.stayId)?.name ?? end.kind);
};

async function openNewTrip(page: Page, on: On) {
  await page.goto('/');
  await on(page).tabs.do.showPlanned();
  await on(page).tripImport.do.open();
}

async function makeTrip(page: Page, on: On) {
  await answerPlacesOf(page, { text: '', places: PLACES });
  await openNewTrip(page, on);
  await on(page).tripImport.do.pickPlace('Trier');
  await on(page).tripImport.do.pickPlace('Colmar');
  await expect(on(page).trip.locators.title).toHaveText(TRIP);
}

fullstackTest('a trip is made, changed and kept', async ({ on, page }) => {
  await makeTrip(page, on);
  const { moveNight, stay, trip, tripDay, tripNight } = on(page);
  await trip.do.setDate('2090-06-02');
  await trip.do.addDay();
  await moveNight.do.searchFor('Todtnau');
  await moveNight.locators.places.first().click();
  await stay.do.open(1);
  await stay.locators.status.selectOption('booked');
  await stay.locators.checkInUntil.fill('22:00');
  await stay.do.save();
  await tripNight(1).locators.moreRests.click();
  await expect.poll(storedNights).toEqual(['Colmar', 'Colmar', 'Todtnau']);

  // Of the two nights only the first: the booking stays for the other.
  await moveNight.do.open(1);
  await moveNight.do.searchFor('Sonne');
  await moveNight.locators.places.first().click();
  await trip.do.choose(english['stay.thisNight']);
  await expect.poll(storedNights).toEqual(['Gasthof Sonne', 'Colmar', 'Todtnau']);
  await trip.do.undo();
  await expect.poll(storedNights).toEqual(['Colmar', 'Colmar', 'Todtnau']);

  await page.reload();
  await expect(trip.locators.title).toHaveText(TRIP);
  await expect(tripNight(1)()).toContainText(english['stay.booked']);
  await expect(tripNight(1).locators.restCount).toHaveText('1 rest day');
  await tripDay(1).do.toggle();
  await expect(tripDay(1)()).toContainText('Trier – Colmar');
  expect(await storedTrip()).toMatchObject({
    name: TRIP,
    startDate: '2090-06-02',
    start: { name: 'Trier' },
    stays: [
      { name: 'Colmar', status: 'booked', checkInUntilMinute: 22 * 60 },
      { name: 'Todtnau', status: 'idea' },
    ],
  });
});

fullstackTest('an exact line is stored, copied and deleted with its trip', async ({ on, page }) => {
  await openNewTrip(page, on);
  const { tabs, trip, tripExport, tripImport, trips } = on(page);
  await tripImport.locators.buttons.fromGpx.click();
  // The file field is there before its dialog is.
  await expect(tripImport.gpx()).toBeVisible();
  await tripImport.gpx.pickFiles([gpxFile({ name: 'Stage 1', points: LINE })]);
  await tripImport.gpx.locators.exact.check();
  await tripImport.gpx.locators.create.click();
  await expect(trip.locators.title).toHaveText('Stage 1');
  await expect(on(page).map()).toHaveAttribute('data-lines', '1');
  const [first] = await devUserTrips();
  await expect.poll(devUserDayRoutes).toMatchObject([{ collectionId: first.id }]);

  await tripExport.do.copyTrip();
  await expect(trip.locators.title).toHaveText('Copy of Stage 1');
  await expect.poll(devUserDayRoutes).toHaveLength(2);
  await trip.do.close();
  await trips.locators.rows.filter({ hasNotText: 'Copy' }).click();
  await expect(trip.locators.title).toHaveText('Stage 1');
  await trip.do.delete();

  await expect.poll(devUserTrips, AFTER_UNDO_WINDOW).toHaveLength(1);
  await expect.poll(devUserDayRoutes).toHaveLength(1);
  const [copy] = await devUserTrips();
  expect(await devUserDayRoutes()).toMatchObject([{ collectionId: copy.id }]);

  // It has its own line, now that the first trip is gone.
  await page.reload();
  await tabs.do.showPlanned();
  await trips.row('Copy of Stage 1').click();
  await tripExport.do.open();
  const [{ text }] = await tripExport.do.save(tripExport.locators.gpx);
  expect(text.match(/<trkpt/g)).toHaveLength(LINE.length);
});

fullstackTest('a deleted trip comes back with Undo', async ({ on, page }) => {
  await makeTrip(page, on);
  const { main, trip, trips } = on(page);
  await trip.do.delete();
  await expect(trips.row(TRIP)).toBeHidden();
  await main.do.undo();
  await expect(trips.row(TRIP)).toBeVisible();
  expect(await storedTrip()).toMatchObject({ name: TRIP });
});
