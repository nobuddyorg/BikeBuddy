import type { Page } from '@playwright/test';
import { json } from '../fixtures/api-mocks';
import { placesAnswer } from '../fixtures/api-responses';
import { english } from '../fixtures/collection-journeys';
import { PLACES_URL, type Lookup } from '../fixtures/planner-journeys';
import { OVER, TWELVE_DAYS, WEEKEND } from '../fixtures/trips';
import { expect, fullstackTest } from './fullstack-test';
import {
  openStoredTrip,
  storedDay,
  storedNights,
  storedStay,
  storedStops,
  storedTrip,
  waitForRoads,
} from './trip-steps';

// A trip changed on the map: places come out of pixels there, and get their names later. The API has to
// take both, and a reload has to draw them where they were put.

const [GATE, CANAL] = WEEKEND.stays.map(({ name }) => name);
const VILLAGE = 'Weiler';
// Its two days are one road, there and back.
const THERE_AND_BACK = { ...OVER, startDate: '2090-10-03' };

/** Every place on the map lies in this village; what is typed is not looked for here. */
const nameEveryPlace = (page: Page) =>
  page.route(PLACES_URL, (route) => {
    const { at } = route.request().postDataJSON() as Lookup;
    return json(route, {
      body: placesAnswer(at ? [{ name: VILLAGE, detail: 'Alsace', ...at }] : []),
    });
  });

fullstackTest('the line of a day gets a stop and another road', async ({ on, page, seed }) => {
  await nameEveryPlace(page);
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { map, trip, tripMap } = on(page);
  const { entries, roads, stops, throughs } = tripMap.locators;
  await tripMap.do.clickDay(2);
  await expect(trip.dayHead(2)).toHaveAttribute('aria-expanded', 'true');
  await tripMap.do.clickDay(2);
  await entries.stop.click();
  await expect(stops).toHaveCount(3);
  await expect
    .poll(async () => (await storedStops())[1].split(', ').sort())
    .toEqual(['Château du Haut-Barr', 'Mont Sainte-Odile', VILLAGE]);

  await waitForRoads(page, on);
  await tripMap.do.clickDay(2);
  await entries.otherRoad.click();
  await expect(roads.choices).toHaveCount(2);
  await roads.choices.nth(1).click();
  await expect
    .poll(async () => (await storedDay(2)).stops.filter(({ through }) => through))
    .toHaveLength(1);

  await page.reload();
  await expect(map()).toHaveAttribute('data-lines', '3');
  await expect(stops).toHaveCount(3);
  await expect(throughs).toHaveCount(1);
});

fullstackTest('a road is closed, and open again', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { trip, tripDay, tripMap } = on(page);
  const { closures, entries } = tripMap.locators;
  await trip.dayHead(2).click();
  await tripMap.do.clickDay(2);
  await entries.closed.click();
  await expect(closures).toHaveCount(1);
  await expect.poll(async () => (await storedDay(2)).avoid).toHaveLength(1);

  await page.reload();
  await expect(closures).toHaveCount(1);
  await tripDay(2).do.openRoads();
  await tripDay(2).locators.openAllRoads.click();
  await expect(closures).toHaveCount(0);
  await expect.poll(async () => 'avoid' in (await storedDay(2))).toBe(false);
});

fullstackTest('markers are dragged, and their places stored', async ({ on, page, seed }) => {
  await nameEveryPlace(page);
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { trip, tripMap } = on(page);
  const [before] = WEEKEND.days[1].stops;
  await trip.dayHead(2).click();
  await tripMap.do.drag(tripMap.pinNamed(before.name), { right: 60 });
  await expect.poll(async () => (await storedDay(2)).stops[0].lon).toBeGreaterThan(before.lon);
  // It is another place now, with the name of that.
  await expect.poll(async () => (await storedDay(2)).stops[0].name).toBe(VILLAGE);

  // Another hotel than the booked one, whose booking is still there.
  await waitForRoads(page, on);
  await tripMap.do.drag(tripMap.pinNamed(GATE), { right: 80, below: -60 });
  await expect.poll(storedNights).toEqual([VILLAGE, CANAL, 'start']);
  expect(await storedStay(GATE)).toMatchObject({ status: 'toCancel', price: { amount: 96 } });
  const moved = await storedStay(VILLAGE);

  await page.reload();
  await expect(trip.locators.toCancel).toContainText(GATE);
  await expect(trip.locators.nights.first()).toContainText(VILLAGE);
  expect(await storedStay(VILLAGE)).toEqual(moved);
});

fullstackTest('a night goes where the road is tapped', async ({ on, page, seed }) => {
  await nameEveryPlace(page);
  await openStoredTrip(page, { on, seed, trip: THERE_AND_BACK });
  const { trip, tripMap } = on(page);
  const [before] = THERE_AND_BACK.stays;
  await trip.dayHead(1).click();
  await tripMap.do.clickDay(1);
  await tripMap.locators.entries.sleep.click();
  // Nearer to the start, which is in the east; the way home begins there too.
  await expect
    .poll(async () => (await storedTrip()).stays.find(({ name }) => name === VILLAGE)?.lon)
    .toBeGreaterThan(before.lon + 0.2);
  expect(await storedNights()).toEqual([VILLAGE, 'start']);

  await waitForRoads(page, on);
  await trip.dayHead(2).click();
  await tripMap.do.clickDay(2);
  await tripMap.locators.entries.split.click();
  await expect(trip.locators.days).toHaveCount(3);
  await expect.poll(storedNights).toEqual([VILLAGE, VILLAGE, 'start']);
  const { days } = await storedTrip();
  expect(days[0].end.stayId).not.toBe(days[1].end.stayId);
});

fullstackTest('the keyboard alone changes a trip on the map', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: THERE_AND_BACK });
  const { lineChooser, map, trip, tripDay, tripMap } = on(page);
  await expect(map()).toHaveAttribute('data-lines', '2');
  await map().focus();
  for (let step = 0; step < 3; step += 1) {
    await page.keyboard.press('-');
    await map.do.settle();
  }
  // The first time selects the day, the second opens the menu of its line.
  for (const outcome of [tripDay(2).locators.addStop, tripMap.locators.entries.stop]) {
    await lineChooser.locators.openAtCentre.focus();
    await page.keyboard.press('Enter');
    await expect(lineChooser.locators.lines.first()).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(outcome).toBeVisible();
  }
  await page.keyboard.press('Enter');
  await expect(trip.locators.status).toHaveText(english['trip.did.stopAdded']);
  // The API keeps a stop whose name nobody knows.
  await expect.poll(async () => (await storedDay(2)).stops).toMatchObject([{ name: '' }]);

  await tripDay(1).locators.menuButton.focus();
  await page.keyboard.press('Enter');
  await tripDay(1).entry('optional').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => storedDay(1)).toMatchObject({ optional: true });
});

fullstackTest('ideas and places beside the road become stops', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: TWELVE_DAYS });
  const { map, trip, tripDay, tripMap, tripNight } = on(page);
  const { ideas, stay, stops } = tripMap.locators;
  await trip.dayHead(6).click();
  await ideas.click();
  await tripMap.do.chooseDay('Day 6');
  await expect.poll(async () => (await storedStops())[5]).toContain('Lac de Joux');
  await expect(ideas).toHaveCount(0);
  await expect(stops).toHaveCount(2);
  await waitForRoads(page, on);
  // The new stop is in the middle now.
  await map.do.clickCentre({ right: 200, below: 100 });
  await expect.poll(async () => (await storedDay(6)).stops).toHaveLength(3);

  // A marker selects its row, and the row its marker.
  await tripMap.pinNamed('Lac de Joux').click();
  await expect(tripDay(6).stop('Lac de Joux')).toBeVisible();
  await trip.dayHead(4).click();
  const hotel = tripMap.pinNamed('Hotel on the Canal, 3 nights');
  await hotel.click();
  await expect(tripNight(2).locators.hotel).toHaveAttribute('aria-expanded', 'true');
  await hotel.click();
  await expect(stay).toContainText('Hotel on the Canal');
});
