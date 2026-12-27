import type { Page } from '@playwright/test';
import { english } from '../fixtures/collection-journeys';
import { gpxFile, northFrom } from '../fixtures/gpx-files';
import { answerPlacesOf } from '../fixtures/itineraries';
import type { On } from '../fixtures/planner-journeys';
import { AFTER_UNDO_WINDOW, expect, fullstackTest } from './fullstack-test';
import { devUserDayRoutes, devUserTrips } from './store';
import { openNewTrip, storedNights, storedTrip } from './trip-steps';

// One journey per way a trip reaches the store or leaves it; the screens' own rules are static specs, and
// what the planning of a trip stores is in the trip-*.spec.ts beside this.
// Roads and places are stand-ins (fullstack-test.ts), a line of the rider's own goes through the host.

const PLACES = {
  Trier: [['Trier', 49.7596, 6.6439]],
  Colmar: [['Colmar', 48.0794, 7.3585]],
  Todtnau: [['Todtnau', 47.8285, 7.9444]],
  Sonne: [['Gasthof Sonne', 48.11, 7.3]],
} satisfies Record<string, [string, number, number][]>;
const TRIP = 'Trier – Colmar';
const LINE = northFrom([47, 8], 40);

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
  const { places, trip, tripExport, tripImport, trips } = on(page);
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
  await places.do.showCollections();
  await trips.locators.rows.filter({ hasNotText: 'Copy' }).click();
  await expect(trip.locators.title).toHaveText('Stage 1');
  await trip.do.delete();

  await expect.poll(devUserTrips, AFTER_UNDO_WINDOW).toHaveLength(1);
  await expect.poll(devUserDayRoutes).toHaveLength(1);
  const [copy] = await devUserTrips();
  expect(await devUserDayRoutes()).toMatchObject([{ collectionId: copy.id }]);

  // It has its own line, now that the first trip is gone.
  await page.reload();
  await trips.do.open('Copy of Stage 1');
  await tripExport.do.open();
  const [{ text }] = await tripExport.do.save(tripExport.locators.gpx);
  expect(text.match(/<trkpt/g)).toHaveLength(LINE.length);
});

fullstackTest('a trip is turned round, and its copy packs and pays anew', async ({ on, page }) => {
  await makeTrip(page, on);
  const { trip, tripExport, tripLists } = on(page);
  await tripLists.do.open('list');
  await tripLists.do.addGroup({ text: 'Passport', group: 'Papers' });
  await tripLists.tick('Passport').check();
  await tripLists.do.close('list');
  await tripLists.do.open('costs');
  const { costs } = tripLists.locators;
  await costs.add.click();
  await costs.name.fill('Toll');
  await costs.planned.fill('40');
  await costs.paid.fill('38');
  await costs.save.click();
  await expect(tripLists.line('Toll')).toContainText('Paid: 38');
  await tripLists.do.close('costs');

  await trip.do.reverse();
  await expect.poll(storedTrip).toMatchObject({
    start: { name: 'Colmar' },
    days: [{ end: { name: 'Trier' } }],
    list: [{ text: 'Passport', done: true }],
    costs: { lines: [{ name: 'Toll', paid: { amount: 38 } }] },
  });

  await tripExport.do.copyTrip();
  await expect(trip.locators.title).toHaveText(`Copy of ${TRIP}`);
  await expect.poll(devUserTrips).toHaveLength(2);
  const copy = (await devUserTrips()).find(({ name }) => name !== TRIP);
  expect(copy).toMatchObject({
    start: { name: 'Colmar' },
    list: [{ text: 'Passport' }],
    costs: { lines: [{ name: 'Toll', planned: { amount: 40 } }] },
  });
  expect(copy?.list?.[0]).not.toHaveProperty('done');
  expect(copy?.costs?.lines?.[0]).not.toHaveProperty('paid');
});

fullstackTest('a deleted trip comes back with Undo', async ({ on, page }) => {
  await makeTrip(page, on);
  const { main, places, trip, trips } = on(page);
  await trip.do.delete();
  await places.do.showCollections();
  await expect(trips.row(TRIP)).toBeHidden();
  await main.do.undo();
  await expect(trips.row(TRIP)).toBeVisible();
  expect(await storedTrip()).toMatchObject({ name: TRIP });
});
