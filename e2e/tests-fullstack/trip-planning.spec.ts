import { english, message } from '../fixtures/collection-journeys';
import { TWELVE_DAYS, WEEKEND } from '../fixtures/trips';
import { expect, fullstackTest } from './fullstack-test';
import {
  openStoredTrip,
  storedDay,
  storedIdeas,
  storedNights,
  storedStops,
  storedTrip,
  waitForRoads,
} from './trip-steps';

// Days, stops, ideas and dates of a trip. The screens merge and send the whole trip each time, so what
// counts is that the API takes every shape they make, and gives it back after a reload.

const [GATE, CANAL] = WEEKEND.stays.map(({ name }) => name);
const [FIRST, SECOND, THIRD] = [
  'Bad Dürkheim',
  'Château du Haut-Barr, Mont Sainte-Odile',
  'Triberg',
];
const TURNED = 'Mont Sainte-Odile, Château du Haut-Barr';
const JOUX = 'Lac de Joux';

fullstackTest('days are moved, split and joined', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { main, trip, tripDay } = on(page);
  await tripDay(1).do.choose('later');
  await expect.poll(storedStops).toEqual([SECOND, FIRST, THIRD]);
  await waitForRoads(page, on);
  await tripDay(1).do.dragTo(tripDay(2)());
  await expect.poll(storedStops).toEqual([FIRST, SECOND, THIRD]);

  // The stop becomes the hotel between the two new days.
  await tripDay(2).do.choose('split');
  await trip.do.choose('Mont Sainte-Odile');
  await expect.poll(storedNights).toEqual([GATE, 'Mont Sainte-Odile', CANAL, 'start']);
  await tripDay(2).do.choose('join');
  await expect.poll(storedNights).toEqual([GATE, CANAL, 'start']);
  await main.do.undo();
  await expect.poll(storedNights).toEqual([GATE, 'Mont Sainte-Odile', CANAL, 'start']);
  await trip.do.undo();
  await expect.poll(storedStops).toEqual([FIRST, SECOND, THIRD]);
});

fullstackTest('days are copied, turned and deleted', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { trip, tripDay } = on(page);
  await tripDay(2).do.choose('reverse');
  await tripDay(2).do.choose('duplicate');
  await tripDay(1).do.choose('loop');
  await expect.poll(storedStops).toEqual([FIRST, '', TURNED, TURNED, THIRD]);
  await tripDay(3).do.choose('delete');
  await expect.poll(storedStops).toEqual([FIRST, '', TURNED, THIRD]);
  // Nothing the rider has chosen is thrown away with the day.
  await expect.poll(storedIdeas).toEqual(TURNED.split(', '));
  await trip.do.reverse();
  await expect.poll(storedStops).toEqual([THIRD, SECOND, '', FIRST]);

  const stored = await storedTrip();
  await page.reload();
  await expect(trip.locators.days).toHaveCount(4);
  await expect(trip.locators.ideas).toHaveText([/Mont Sainte-Odile/, /Château du Haut-Barr/]);
  await tripDay(2).do.toggle();
  await expect(tripDay(2).locators.stops).toHaveText([/Château du Haut-Barr/, /Sainte-Odile/]);
  // Reading a trip is no change.
  expect((await storedTrip()).revision).toBe(stored.revision);
});

fullstackTest('a day has times, roads and words of its own', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: TWELVE_DAYS });
  const { trip, tripDay } = on(page);
  const day = tripDay(2);
  await day.do.choose('note');
  await trip.do.writeDay({ title: 'Castles', note: 'Tickets at the gate.' });
  await day.do.toggle();
  await day.locators.departAt.fill('08:15');
  await day.do.chooseForStop('Château du Haut-Barr', 'visit');
  await trip.do.choose('45 min');
  await day.do.chooseForStop('Mont Sainte-Odile', 'through');
  await day.do.openRoads();
  await day.locators.breaks.selectOption('45');
  await day.locators.motorway.selectOption('30');
  await day.locators.motorwayAt.selectOption('both');
  await expect
    .poll(() => storedDay(2))
    .toMatchObject({
      title: 'Castles',
      note: 'Tickets at the gate.',
      departMinute: 8 * 60 + 15,
      breakMinutes: 45,
      motorwayKm: 30,
      motorwayAt: 'both',
      stops: [{ visitMinutes: 45 }, { through: true }],
    });

  await page.reload();
  await expect(day.locators.head).toContainText('Castles');
  await expect(day.locators.departAt).toHaveValue('08:15');
  await expect(day.locators.stops.last()).toContainText(english['trip.stopThrough']);
});

fullstackTest('a day has a plan B, and can be skipped', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: TWELVE_DAYS });
  const { trip, tripDay } = on(page);
  // A day without stops can look for curves; its plan B has none.
  const curvy = tripDay(8);
  await curvy.do.toggle();
  await curvy.do.openRoads();
  await curvy.locators.curvy.check();
  await curvy.do.choose('plan-b');
  await curvy.locators.curvy.uncheck();
  await curvy.locators.swapPlanB.click();
  await expect
    .poll(() => storedDay(8))
    .toMatchObject({ curvy: true, stops: [], planB: { stops: [] } });
  await curvy.do.choose('optional');
  await curvy.do.choose('skip');
  await expect(trip.locators.figures).toContainText('11 days');
  await expect.poll(() => storedDay(8)).toMatchObject({ optional: true, skipped: true });

  await page.reload();
  await expect(tripDay(8)()).toContainText(english['trip.skipped']);
  await tripDay(8).do.choose('restore');
  await expect(trip.locators.figures).toContainText('12 days');
  await expect.poll(async () => (await storedDay(8)).skipped).toBeUndefined();
});

fullstackTest('stops go from day to day, and to the ideas', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: TWELVE_DAYS });
  const { trip, tripDay, tripMap } = on(page);
  const second = tripDay(2);
  await second.do.toggle();
  await second.do.dragStop({ name: 'Mont Sainte-Odile', to: 'Château du Haut-Barr' });
  await expect.poll(async () => (await storedStops())[1]).toBe(TURNED);
  await second.locators.addStop.click();
  await trip.do.findPlace('Rüdesheim');
  await expect.poll(async () => (await storedStops())[1]).toContain('Rüdesheim');
  await second.do.chooseForStop('Rüdesheim', 'remove');
  await second.do.chooseForStop('Mont Sainte-Odile', 'to-day');
  // Not one of the days from 10 on.
  await tripMap.do.chooseDay('Day 1');
  await expect
    .poll(async () => (await storedStops()).slice(0, 2))
    .toEqual([`${FIRST}, Mont Sainte-Odile`, 'Château du Haut-Barr']);
  await tripDay(1).do.chooseForStop('Bad Dürkheim', 'to-ideas');
  await expect.poll(storedIdeas).toEqual(['Cheese cellar in Jura', JOUX, 'Bad Dürkheim']);
});

fullstackTest('ideas are written, used and taken back', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: TWELVE_DAYS });
  const { main, trip, tripDay } = on(page);
  const { idea, ideas } = trip.locators;
  await ideas.filter({ hasText: JOUX }).getByTestId('trip-idea-to-day').click();
  await trip.do.choose('Day 6');
  await trip.do.addIdea({ name: 'Glass museum', note: 'Rainy day' });
  await ideas.filter({ hasText: 'Cheese cellar' }).getByTestId('trip-edit-idea').click();
  await idea.note.fill('Closed on Tuesdays');
  await idea.save.click();
  await ideas.filter({ hasText: 'Glass museum' }).getByTestId('trip-edit-idea').click();
  await idea.remove.click();
  await expect.poll(storedIdeas).toEqual(['Cheese cellar in Jura']);
  await main.do.undo();
  await expect.poll(storedIdeas).toEqual(['Cheese cellar in Jura', 'Glass museum']);

  await page.reload();
  await expect(ideas).toHaveCount(2);
  await expect(ideas.first()).toContainText('Closed on Tuesdays');
  // Still open, as it was before.
  await expect(tripDay(6).stop(JOUX)).toBeVisible();
});

fullstackTest('dates and what holds for all days change', async ({ on, page, seed }) => {
  await openStoredTrip(page, { on, seed, trip: WEEKEND });
  const { trip, tripDay, tripNight, trips } = on(page);
  const { buttons, hints } = trip.locators;
  await buttons.later.click();
  // Now the hotel is booked for the day before.
  await expect(hints).toContainText([GATE]);
  await trip.do.settleHint(GATE);
  await expect.poll(async () => (await storedTrip()).startDate).toBe('2090-06-02');

  await trip.do.setLongDay(4);
  await expect(tripDay(3).locators.warningSign).toBeVisible();
  await trip.do.settleHint('Day 3');
  await expect.poll(() => storedDay(3)).toMatchObject({ transfer: true });
  await trip.do.setMotorwayForAll(50);
  await trip.do.changeStart('Rüdesheim');
  await trip.do.rename('Over the crest');
  await tripNight(2).locators.hotel.click();
  await tripNight(2).locators.moreRests.click();
  await expect.poll(storedTrip).toMatchObject({
    name: 'Over the crest',
    start: { name: 'Rüdesheim' },
    defaults: { motorwayKm: 50, longDayHours: 4 },
    days: [{}, {}, { stops: [] }, { transfer: true }],
  });

  await trip.do.clearDate();
  await expect.poll(async () => 'startDate' in (await storedTrip())).toBe(false);
  await page.keyboard.press('Control+z');
  await expect(trip.locators.status).toHaveText(
    message('trip.undone', { change: english['trip.did.date'] }),
  );
  await expect.poll(async () => (await storedTrip()).startDate).toBe('2090-06-02');
  await trip.do.close();
  await expect(trips.row('Over the crest')).toContainText('4 days');
});
