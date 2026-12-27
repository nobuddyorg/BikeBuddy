import { expect, json, mockPlan, mockTour, staticTest } from '../fixtures/api-mocks';
import { english } from '../fixtures/collection-journeys';
import { gpxFile, northFrom } from '../fixtures/gpx-files';
import type { TripBody } from '../fixtures/trip-api';
import { accountWith, dayOf, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { PREPARED, TWELVE_DAYS, WEEKEND } from '../fixtures/trips';
import { tapHeightOf } from '../geometry';

// A trip taken along: every file is read back as another program would read it.

const LAKE = mockPlan({ id: '33333333-3333-4333-8333-000000000001', name: 'To the lake' });
const FRANKFURT = WEEKEND.start;

interface TripFile {
  format: string;
  version: number;
  trip: TripBody;
  lines: { lineId: string; points: [number, number][] }[];
}

const readTripFile = (text: string) => JSON.parse(text) as TripFile;
const occurrences = (text: string, part: string) => text.split(part).length - 1;
/** Long lines are folded in a calendar file. */
const unfolded = (calendar: string) => calendar.replaceAll('\r\n ', '');
const uidsOf = (calendar: string) =>
  [...calendar.matchAll(/^UID:(.+)\r$/gm)].map(([, uid]) => uid).sort();

staticTest.use({ mockAccount: { ...accountWith(WEEKEND, TWELVE_DAYS), plans: [LAKE] } });

staticTest.describe('the calendar', () => {
  staticTest('has every day and booking', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { do: act, locators } = on(page).tripExport;
    await act.open();
    await on(page).a11y.check('taking a trip along');

    const [{ name, text }] = await act.save(locators.calendar);

    expect(name).toBe('Vosges_weekend.ics');
    const calendar = unfolded(text);
    expect(calendar).toMatch(/^BEGIN:VCALENDAR\r\n/);
    expect(calendar).toMatch(/END:VCALENDAR\r\n$/);
    expect(occurrences(calendar, 'BEGIN:VEVENT')).toBeGreaterThanOrEqual(3);
    expect(calendar).toContain('Hotel at the Gate');
    expect(calendar).toContain('20900602');
  });

  staticTest('of a later file changes or cancels the entries', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { do: act, locators } = on(page).tripExport;
    await act.open();
    const [first] = await act.save(locators.calendar);
    await locators.close.click();
    await on(page).trip.do.setDate('2090-06-09');

    await act.open();
    const [second] = await act.save(locators.calendar);

    const uids = uidsOf(second.text);
    for (const uid of uidsOf(first.text)) expect(uids).toContain(uid);
    expect(unfolded(second.text)).toMatch(/SEQUENCE:[1-9]/);
  });

  staticTest('needs a date', async ({ on, page }) => {
    await openTrip(page, { on, trip: TWELVE_DAYS });
    const { do: act, locators } = on(page).tripExport;
    await act.open();
    await locators.calendar.click();

    await expect(locators.error).toHaveText(english['trip.refused.noDate']);
  });
});

staticTest('GPX is one file, or one per day', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const { do: act, locators } = on(page).tripExport;
  await act.open();

  const [whole] = await act.save(locators.gpx);
  const perDay = await act.save(locators.gpxPerDay, 3);

  expect(whole.name).toBe('Vosges_weekend.gpx');
  expect(occurrences(whole.text, '<trk>')).toBe(3);
  expect(perDay.map(({ name }) => name)).toEqual([
    'Vosges_weekend_Day_1.gpx',
    'Vosges_weekend_Day_2.gpx',
    'Vosges_weekend_Day_3.gpx',
  ]);
  for (const { text } of perDay) {
    expect(occurrences(text, '<trk>')).toBe(1);
    expect(occurrences(text, '<trkpt')).toBeGreaterThan(50);
  }
  await expect(locators.error).toBeHidden();
});

staticTest.describe('days without a road', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of 400/] } });

  staticTest('are named, the others are in the file', async ({ on, page }) => {
    await page.route('**/api/v1/collections/*/routes', (route) => {
      const { dayId } = route.request().postDataJSON() as { dayId: string };
      return dayId === dayOf(WEEKEND, 2).id
        ? json(route, { status: 400, body: { error: 'errors.routeNotFound' } })
        : route.fallback();
    });
    await openTrip(page, { on, trip: WEEKEND });
    const { do: act, locators } = on(page).tripExport;
    await act.open();

    const [{ text }] = await act.save(locators.gpx);

    expect(occurrences(text, '<trk>')).toBe(2);
    await expect(locators.status).toContainText('Day 2');
  });
});

staticTest.describe('the trip file', () => {
  staticTest('keeps home and what is private back', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { do: act, locators } = on(page).tripExport;
    await act.open();
    await expect(locators.hideHome).toBeChecked();

    const [{ name, text }] = await act.save(locators.file);

    expect(name).toBe('Vosges_weekend.json');
    const { trip } = readTripFile(text);
    expect(trip.stays.map(({ status }) => status)).toEqual(['idea', 'idea', 'idea']);
    expect(text).not.toContain(String(FRANKFURT.lat));
    for (const secret of ['+33 0', 'gate.example', '96', 'Garage']) {
      expect(text).not.toContain(secret);
    }
  });

  staticTest('has what the rider ticks', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { do: act, locators } = on(page).tripExport;
    await act.open();
    for (const line of await locators.choiceLines.all()) {
      await line.scrollIntoViewIfNeeded();
      expect(await tapHeightOf(line)).toBeGreaterThanOrEqual(44);
    }
    await locators.hideHome.uncheck();
    for (const box of [locators.notes, locators.contacts, locators.prices]) await box.check();

    const [{ text }] = await act.save(locators.file);

    const { trip } = readTripFile(text);
    expect(trip.start).toEqual(FRANKFURT);
    expect(trip.stays[0].price).toEqual({ amount: 96, currency: 'EUR' });
    expect(trip.stays[0].phone).toBe('+33 0 00 00 00 00');
    expect(trip.stays[2].note).toBe('Garage in the yard');
  });

  staticTest.describe('of a trip with a list and costs', () => {
    staticTest.use({ mockAccount: accountWith(PREPARED) });

    staticTest('makes the same trip again', async ({ on, page, collectionApi }) => {
      await openTrip(page, { on, trip: PREPARED });
      const { do: act, locators } = on(page).tripExport;
      await act.open();
      await locators.hideHome.uncheck();
      for (const box of [locators.notes, locators.prices]) await box.check();
      const [{ name, text }] = await act.save(locators.file);
      await locators.close.click();
      await on(page).trip.do.close();
      await on(page).tripImport.do.open();

      const file = { name, mimeType: 'application/json', buffer: Buffer.from(text) };
      await on(page).tripImport.do.pickTripFile(file);

      await expect(on(page).trip.locators.title).toHaveText(PREPARED.name);
      const copies = () =>
        collectionApi.storedTrips().filter((trip) => trip.name === PREPARED.name);
      await expect.poll(copies).toHaveLength(2);
      expect(copies()[1].days.map(({ stops }) => stops.map((stop) => stop.name))).toEqual(
        PREPARED.days.map(({ stops }) => stops.map((stop) => stop.name)),
      );
      // Nothing is packed, paid or uploaded for the copy.
      expect(copies()[1].list?.map(({ text: line, done }) => [line, done])).toEqual([
        ['Passport', undefined],
        ['Green card', undefined],
        ['Chain spray', undefined],
      ]);
      expect(copies()[1].costs?.lines).toMatchObject([{ name: 'Toll', planned: { amount: 40 } }]);
      expect(copies()[1].costs?.lines[0]).not.toHaveProperty('paid');
      expect(copies()[1].papers).toBeUndefined();
    });
  });

  staticTest('without a start asks for one', async ({ on, page, collectionApi }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { do: act, locators } = on(page).tripExport;
    await act.open();
    const [{ name, text }] = await act.save(locators.file);
    await locators.close.click();
    await on(page).trip.do.close();
    await on(page).tripImport.do.open();
    const file = { name, mimeType: 'application/json', buffer: Buffer.from(text) };
    await on(page).tripImport.do.pickTripFile(file);
    await expect(on(page).tripImport.locators.question).toHaveText(english['trip.fileNeedsStart']);

    await on(page).tripImport.do.pickPlace('Rüdesheim');

    await expect(on(page).trip.locators.days).toHaveCount(3);
    expect(collectionApi.storedTrips().map(({ start }) => start.name)).toContain('Rüdesheim');
  });

  staticTest('of another program is refused', async ({ on, page }) => {
    await page.goto('/');
    await on(page).tabs.do.showPlanned();
    await on(page).tripImport.do.open();
    const buffer = Buffer.from('{"format":"something else"}');
    await on(page).tripImport.do.pickTripFile({
      name: 'other.json',
      mimeType: 'application/json',
      buffer,
    });

    await expect(on(page).tripImport.locators.error).not.toBeEmpty();
    await expect(on(page).tripImport()).toBeVisible();
  });
});

staticTest('the road book is on paper only', async ({ on, page }) => {
  await page.addInitScript(() => {
    window.print = () => document.body.setAttribute('data-printed', 'yes');
  });
  await openTrip(page, { on, trip: WEEKEND });
  const { do: act, locators } = on(page).tripExport;
  await act.open();
  await locators.print.click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');
  await expect(locators.roadBook).toBeHidden();

  await page.emulateMedia({ media: 'print' });

  await expect(locators.roadBook).toBeVisible();
  await expect(locators.card).toBeHidden();
  // Of the whole trip, and of each day: a page of its own.
  await expect(locators.roadBookPages).toHaveCount(1 + WEEKEND.days.length);
  const day = locators.roadBookPages.nth(1);
  for (const part of ['Day 1 · Fri', '09:00', 'Hotel at the Gate', 'Main Street 1', '112']) {
    await expect(day).toContainText(part);
  }
  await expect(day.locator('polyline')).toHaveCount(1);
  await expect(locators.roadBook).toContainText('Triberg');
  await expect(page).toHaveTitle(WEEKEND.name);
  await page.emulateMedia({ media: 'screen' });
  await locators.close.click();
  await expect(locators.roadBook).toBeEmpty();
  await expect(page).toHaveTitle(/BikeBuddy/);
});

staticTest(
  'a copy keeps its own lines when the first trip is gone',
  async ({ on, page, collectionApi }) => {
    await page.goto('/');
    await on(page).tabs.do.showPlanned();
    await on(page).tripImport.do.open();
    await on(page).tripImport.locators.buttons.fromGpx.click();
    const { gpx } = on(page).tripImport;
    await expect(gpx()).toBeVisible();
    await gpx.pickFiles([gpxFile({ name: 'Stage 1', points: northFrom([47, 8], 40) })]);
    await gpx.locators.exact.check();
    await gpx.locators.create.click();
    await expect(on(page).trip.locators.title).toHaveText('Stage 1');

    await on(page).tripExport.do.copyTrip();

    await expect(on(page).trip.locators.title).toHaveText('Copy of Stage 1');
    await expect(on(page).trip.dayHead(1)).toContainText('40 km');
    const trips = collectionApi.storedTrips();
    const [first, copy] = trips.filter(({ name }) => name.endsWith('Stage 1'));
    expect(copy.days[0].lineId).toBe(first.days[0].lineId);
    expect(copy.id).not.toBe(first.id);
  },
);

staticTest.describe('a day', () => {
  staticTest('is a GPX file of its own', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { do: act, locators } = on(page).tripExport;
    await act.openDayMenu(2);

    const [{ name, text }] = await act.save(locators.dayGpx);

    expect(name).toBe('Vosges_weekend_Day_2.gpx');
    expect(occurrences(text, '<trk>')).toBe(1);
  });

  staticTest('becomes a saved plan', async ({ on, page, planApi }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { do: act, locators } = on(page).tripExport;
    await act.openDayMenu(2);

    await locators.dayToPlans.click();

    await expect.poll(() => planApi.stored()).toHaveLength(2);
    const plan = planApi.stored().find(({ id }) => id !== LAKE.id);
    expect(plan?.stops.map(({ name }) => name)).toEqual([
      'Hotel at the Gate',
      'Château du Haut-Barr',
      'Mont Sainte-Odile',
      'Hotel on the Canal',
    ]);
    await on(page).trip.do.close();
    await expect(on(page).plans.locators.rows).toHaveCount(2);
  });
});

staticTest.describe('a saved plan', () => {
  staticTest('becomes a day of a trip', async ({ on, page, collectionApi }) => {
    await page.goto('/');
    await on(page).plans.do.open(LAKE.name);
    const { locators } = on(page).tripExport;
    await on(page).planner.do.openMenu();
    await locators.planAsDay.click();
    await expect(locators.choices).toHaveText([
      /Vosges weekend/,
      /Vosges, Jura and Black Forest/,
      english['trip.new'],
    ]);
    await on(page).a11y.check('which trip gets the plan');

    await locators.choices.filter({ hasText: WEEKEND.name }).click();

    await expect(on(page).trip.locators.title).toHaveText(WEEKEND.name);
    await expect(on(page).trip.locators.days).toHaveCount(4);
    await expect(on(page).planner()).toBeHidden();
    await expect.poll(() => storedTrip(collectionApi, WEEKEND).days).toHaveLength(4);
    await on(page).trip.locators.buttons.undo.click();
    await expect(on(page).trip.locators.days).toHaveCount(3);
  });

  staticTest('starts a new trip', async ({ on, page }) => {
    await page.goto('/');
    await on(page).plans.do.open(LAKE.name);
    await on(page).planner.do.openMenu();
    await on(page).tripExport.locators.planAsDay.click();
    await on(page).tripExport.locators.choices.last().click();

    await expect(on(page).trip.locators.days).toHaveCount(1);
  });
});

staticTest.describe('home that only the rides know', () => {
  staticTest.use({
    mockAccount: {
      ...accountWith(WEEKEND),
      tours: [mockTour({ id: '11111111-1111-4111-8111-000000000001', name: 'Home' })],
    },
    allowedConsoleErrors: { matching: [/500/] },
  });

  staticTest('is not known: there is no file', async ({ on, page }) => {
    await page.route('**/api/v1/map', (route) =>
      json(route, { status: 500, body: { error: 'errors.unexpected' } }),
    );
    await openTrip(page, { on, trip: WEEKEND });
    const { do: act, locators } = on(page).tripExport;
    await act.open();
    await locators.file.click();

    await expect(locators.error).toHaveText(english['share.homeUnknown']);
  });
});
