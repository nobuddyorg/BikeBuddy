import { english, message } from '../fixtures/collection-journeys';
import { WEEKEND } from '../fixtures/trips';
import { expect, fullstackTest } from './fullstack-test';
import { devUserPlans, devUserTrips } from './store';
import { openStoredTrip, storedTrip } from './trip-steps';

// A trip out of the app, and in again: files made of what the API has stored, and plans that become days
// and days that become plans.

const occurrences = (text: string, part: string) => text.split(part).length - 1;
const uidsOf = (calendar: string) =>
  [...calendar.matchAll(/^UID:(.+)\r$/gm)].map(([, uid]) => uid).sort();

fullstackTest('goes into calendar, satnav, print and a picture', async ({ on, page, seed }) => {
  await page.addInitScript(() => {
    window.print = () => document.body.setAttribute('data-printed', 'yes');
  });
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { modal, trip, tripExport } = on(page);
  const { do: act, locators } = tripExport;
  await act.open();
  const [first] = await act.save(locators.calendar);
  await locators.close.click();
  await trip.do.setDate('2090-06-09');
  await page.reload();
  await act.open();
  const [second] = await act.save(locators.calendar);
  // The same entries once more, and the calendar is told that they are newer.
  expect(uidsOf(second.text)).toEqual(expect.arrayContaining(uidsOf(first.text)));
  expect(second.text).toContain('20900609');
  await expect.poll(async () => (await storedTrip()).calendarSequence).toBeGreaterThan(0);

  const [whole] = await act.save(locators.gpx);
  expect(occurrences(whole.text, '<trk>')).toBe(3);
  const perDay = await act.save(locators.gpxPerDay, 3);
  expect(perDay.map(({ text }) => occurrences(text, '<trk>'))).toEqual([1, 1, 1]);
  await locators.print.click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');
  await page.emulateMedia({ media: 'print' });
  await expect(locators.roadBook).toContainText('Hotel at the Gate');
  await page.emulateMedia({ media: 'screen' });
  await locators.close.click();

  await act.openPicture();
  await expect(modal.share.locators.preview).toHaveAccessibleName(/Vosges weekend.*Days 3/);
  const download = page.waitForEvent('download');
  await modal.share.do.submit();
  expect((await download).suggestedFilename()).toBe('Vosges_weekend.png');
});

fullstackTest('its file makes the same trip again', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { trip, tripExport, tripImport } = on(page);
  const { do: act, locators } = tripExport;
  await act.open();
  await locators.hideHome.uncheck();
  for (const box of [locators.notes, locators.contacts, locators.prices]) await box.check();
  const [{ name, text }] = await act.save(locators.file);
  await locators.hideHome.check();
  const [withoutHome] = await act.save(locators.file);
  await locators.close.click();
  await trip.do.close();

  const pick = async (content: string) => {
    await tripImport.do.open();
    const buffer = Buffer.from(content);
    await tripImport.do.pickTripFile({ name, mimeType: 'application/json', buffer });
  };
  await pick(text);
  await expect(trip.locators.title).toHaveText(WEEKEND.name);
  await expect.poll(async () => (await devUserTrips()).length).toBe(2);
  const copy = (await devUserTrips()).find(({ id }) => id !== WEEKEND.id);
  // New ids, so that the two never mix; bookings are not anyone else's.
  expect(copy?.days.map(({ id }) => id)).not.toContain(WEEKEND.days[0].id);
  expect(copy).toMatchObject({
    start: WEEKEND.start,
    days: WEEKEND.days.map(({ stops }) => ({ stops: stops.map((stop) => ({ name: stop.name })) })),
    stays: [{ status: 'idea', price: { amount: 96 }, phone: '+33 0 00 00 00 00' }, {}, {}],
  });

  await trip.do.close();
  await pick(withoutHome.text);
  await expect(tripImport.locators.question).toHaveText(english['trip.fileNeedsStart']);
  await tripImport.do.pickPlace('Rüdesheim');
  await expect(trip.locators.days).toHaveCount(3);
  await expect
    .poll(async () => (await devUserTrips()).map(({ start }) => start.name).sort())
    .toEqual(['Frankfurt', 'Frankfurt', 'Rüdesheim']);
});

fullstackTest('a day becomes a plan, and a plan a day', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { main, places, planner, plans, trip, tripDay, tripExport } = on(page);
  await tripDay(2).do.choose('to-plans');
  await expect(main.locators.toasts).toContainText(message('trip.dayInPlans', { number: 2 }));
  const [plan] = await devUserPlans();
  expect(plan.stops.map(({ name }) => name)).toEqual([
    'Hotel at the Gate',
    'Château du Haut-Barr',
    'Mont Sainte-Odile',
    'Hotel on the Canal',
  ]);
  expect(plan.points?.length).toBeGreaterThan(50);

  await trip.do.close();
  await places.do.showTours();
  await plans.do.open(plan.name);
  await planner.do.openMenu();
  await tripExport.locators.planAsDay.click();
  await tripExport.locators.choices.filter({ hasText: WEEKEND.name }).click();
  await expect(planner()).toBeHidden();
  await expect(trip.locators.days).toHaveCount(4);
  await expect
    .poll(async () => (await storedTrip()).days.at(-1)?.stops.map(({ name }) => name))
    .toEqual(expect.arrayContaining(['Château du Haut-Barr', 'Mont Sainte-Odile']));
  // It went the other way than the trip ends, so there is a way to it as well.
  await page.reload();
  await expect(trip.locators.days).toHaveCount(4);
  await expect(on(page).map()).toHaveAttribute('data-lines', '4');
});
