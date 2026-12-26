import { english } from '../fixtures/collection-journeys';
import { gpxFile, northFrom } from '../fixtures/gpx-files';
import { ENGLISH_ANSWER, answerPlacesOf } from '../fixtures/itineraries';
import { expect, fullstackTest } from './fullstack-test';
import { devUserDayRoutes } from './store';
import { openNewTrip, storedDay, storedNights, storedStops, storedTrip } from './trip-steps';

// Every way to a trip out of something that is there: what the reader of a text, a file or a plan makes
// is a whole trip at once, which the API takes or refuses as a whole.

const { places } = ENGLISH_ANSWER;

fullstackTest.describe('from an AI', () => {
  fullstackTest.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  fullstackTest('its answer becomes days, nights and rest', async ({ on, page }) => {
    await answerPlacesOf(page, {
      text: '',
      places: { ...places, 'Bad Wildbad': [['Bad Wildbad', 48.7503, 8.5507]] },
    });
    await openNewTrip(page, on);
    const { trip, tripImport, tripNight } = on(page);
    const { text } = tripImport;
    const { locators } = text;
    await tripImport.locators.buttons.fromText.click();
    await locators.start.fill('Limburg an der Lahn');
    await locators.days.fill('6');
    await locators.wishes.fill('Castles');
    await locators.copy.click();
    await expect(locators.copied).toHaveText(english['trip.textCopied']);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Castles');

    // One place nobody knows, and one that is found under another name only.
    await text.read(
      ENGLISH_ANSWER.text
        .replace('Mummelsee, DE', 'Castle X > Mummelsee, DE')
        .replace('Bad Herrenalb, DE', 'Wildbad, DE'),
    );
    await expect(locators.checkedDays).toHaveCount(6);
    // Open by themselves, as nobody can tell which of them is meant.
    await locators.choices.filter({ hasText: 'Munster' }).last().click();
    await locators.choices.filter({ hasText: 'Ludwigswinkel' }).click();
    await locators.create.click();
    await expect(locators.error).toHaveText(/Still open: Castle X · Wildbad, DE\./);
    await locators.leaveOut.first().click();
    await locators.search.fill('Bad Wildbad');
    await locators.search.press('Enter');
    await locators.choices.click();
    await locators.create.click();
    await expect(trip.locators.days).toHaveCount(6);

    expect(await storedNights()).toEqual([
      'Wissembourg',
      'Munster',
      'Munster',
      'Todtnau',
      'Baden-Baden',
      'start',
    ]);
    expect(await storedTrip()).toMatchObject({
      name: 'Black Forest & Vosges – Castles, Curves and Mountain Passes',
      start: { name: 'Limburg an der Lahn', lat: 50.3836 },
      stays: expect.arrayContaining([expect.objectContaining({ name: 'Munster', lon: 7.1371568 })]),
    });
    expect((await storedStops()).at(-1)).toBe('Mummelsee, Ludwigswinkel, Bad Wildbad, Heidelberg');

    await page.reload();
    await expect(trip.locators.days).toHaveCount(6);
    await expect(tripNight(2)()).toContainText('2 nights');
    await expect(tripNight(2).locators.restCount).toHaveText('1 rest day');
  });
});

fullstackTest('a long GPX line is split into days that keep it', async ({ on, page }) => {
  const line = northFrom([46, 8], 100);
  await openNewTrip(page, on);
  const { trip, tripDay, tripImport } = on(page);
  const { gpx } = tripImport;
  await tripImport.locators.buttons.fromGpx.click();
  await expect(gpx()).toBeVisible();
  await gpx.pickFiles([gpxFile({ name: 'All of it', points: line })]);
  await gpx.splitAfter({ unit: 'km', value: 30 });
  await expect(gpx.locators.files).toContainText('4 days');
  await gpx.locators.exact.check();
  await gpx.locators.create.click();
  await expect(trip.locators.days).toHaveCount(4);

  // Measured by the API, which holds each line beside the trip.
  await expect(trip.locators.figures).toContainText(/\d+\skm/);
  await expect.poll(devUserDayRoutes).toHaveLength(4);
  const { days } = await storedTrip();
  expect(new Set(days.map(({ lineId }) => lineId)).size).toBe(4);

  await page.reload();
  await tripDay(2).do.toggle();
  await expect(tripDay(2)()).toContainText(english['trip.exactLine']);
  await tripDay(2).locators.makeMovable.click();
  await expect(tripDay(2).locators.stops).not.toHaveCount(0);
  await expect.poll(async () => 'lineId' in (await storedDay(2))).toBe(false);
  expect((await storedDay(2)).stops.length).toBeGreaterThan(0);
  await trip.do.undo();
  await expect.poll(async () => (await storedDay(2)).lineId).toBe(days[1].lineId);
});

fullstackTest('saved plans become the days of a trip', async ({ on, page, seed }) => {
  for (const name of ['Down the Rhine', 'Over the Taunus']) await seed.plan({ name });
  await page.goto('/');
  const { list, plans, tabs, trip, tripImport, trips } = on(page);
  await tabs.do.showPlanned();
  await list.do.enterSelectMode();
  await plans.row('Down the Rhine').click();
  await trips.locators.buttons.fromSelected.click();
  await tripImport.plans.plan('Over the Taunus').click();
  await tripImport.plans.locators.create.click();
  await expect(trip.locators.days).toHaveCount(2);
  expect(await storedTrip()).toMatchObject({
    start: { name: 'Rüdesheim' },
    days: [{ motorwayKm: 20, curvy: true }, {}],
  });
  await trip.do.close();
  // The plans are still there on their own.
  await expect(plans.locators.rows).toHaveCount(2);
});

fullstackTest('two taps on the map are a trip', async ({ on, page }) => {
  await openNewTrip(page, on);
  const { map, trip, tripDay, tripImport } = on(page);
  await map.do.clickCentre();
  await expect(tripImport.locators.question).toHaveText(english['trip.whereEnd']);
  await map.do.clickCentre({ right: 90, below: 40 });
  await expect(trip.locators.days).toHaveCount(1);
  const { start, days } = await storedTrip();
  // Without names, as nobody knows any out there.
  expect([start.name, days[0].end.kind, days[0].end.name]).toEqual(['', 'place', '']);
  await page.reload();
  await expect(tripDay(1).locators.head).toContainText(/\d+\skm/);
});
