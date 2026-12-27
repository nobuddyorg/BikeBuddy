import type { Page } from '@playwright/test';
import { json, ROUTE_ANSWER } from '../fixtures/api-mocks';
import { english } from '../fixtures/collection-journeys';
import { type Lookup, PLACES_URL, PLAN_URL } from '../fixtures/planner-journeys';
import { expect, fullstackTest } from './fullstack-test';
import { openNewTrip, storedNights, storedStops, storedTrip, waitForRoads } from './trip-steps';

// The helpers for planning, from nothing to a trip that is ready to go. Each adds its own part to one
// document, so what counts is that the API takes them together and gives all of it back.

const PLACES: Record<string, [number, number]> = {
  Frankfurt: [50.1, 8.7],
  Gérardmer: [48.1, 6.9],
};

/** To the Vosges and back: 600 km in 12 hours, always as fast. */
const ROUND_TRIP = {
  ...ROUTE_ANSWER,
  points: [PLACES.Frankfurt, [49.1, 7.8], PLACES.Gérardmer, [49.1, 8.4], PLACES.Frankfurt],
  distanceKm: 600,
  durationSeconds: 43_200,
  pace: [
    [0, 0],
    [600, 43_200],
  ],
};

/** The two places by name; towns and petrol stations are answered as for every test. */
async function mockRoundTrip(page: Page) {
  await page.route(PLAN_URL, (route) => json(route, { body: ROUND_TRIP }));
  await page.route(PLACES_URL, (route) => {
    const { text } = route.request().postDataJSON() as Lookup;
    if (!text) return route.fallback();
    const [lat, lon] = PLACES[text];
    return json(route, { body: { places: [{ name: text, detail: 'Somewhere', lat, lon }] } });
  });
}

fullstackTest('a first draft becomes a trip that is ready to go', async ({ on, page }) => {
  await mockRoundTrip(page);
  await openNewTrip(page, on);
  const { firstDraft, onTheWay, trip, tripDay, tripLists } = on(page);
  await firstDraft.do.open();
  await firstDraft.do.pick('start', 'Frankfurt');
  await firstDraft.locators.roundTrip.check();
  await firstDraft.do.pick('wishes', 'Gérardmer');
  await firstDraft.locators.show.click();
  const { create, days, towns } = firstDraft.locators.result;
  await expect(days).toHaveCount(3);
  await expect(towns).toBeEmpty();
  await create.click();
  await expect(trip.locators.days).toHaveCount(3);
  await waitForRoads(page, on);
  await expect.poll(storedNights).toEqual(['La Bresse', 'La Bresse', 'start']);
  expect((await storedStops()).join()).toContain('Gérardmer');

  await tripLists.do.open('list');
  await tripLists.do.addGroup({ text: 'Chain spray', group: 'Motorcycle' });
  await tripLists.do.addGroup({ text: 'Rain trousers', group: 'Clothes' });
  await tripLists.tick('Chain spray').check();
  await tripLists.do.close('list');

  await tripLists.do.open('costs');
  const { costs } = tripLists.locators;
  await costs.add.click();
  await costs.name.fill('Motorway sticker');
  await costs.planned.fill('10.50');
  await costs.save.click();
  await expect(tripLists.line('Motorway sticker')).toContainText('10.50');
  await tripLists.do.close('costs');

  await tripDay(1).do.toggle();
  await tripDay(1).do.choose('nearby');
  await onTheWay.do.search(english['nearby.fuel']);
  await onTheWay.do.add('Station at the Bridge');
  await expect(onTheWay()).toBeHidden();
  await expect.poll(storedStops).toContainEqual('Station at the Bridge');

  await page.reload();
  await expect(trip.locators.days).toHaveCount(3);
  await tripLists.do.open('list');
  await expect(tripLists.tick('Chain spray')).toBeChecked();
  await expect(tripLists.tick('Rain trousers')).not.toBeChecked();
  await tripLists.do.close('list');
  await tripLists.do.open('costs');
  await expect(tripLists.line('Motorway sticker')).toContainText('10.50');
  await tripLists.do.close('costs');

  // Still the opened day.
  await expect(tripDay(1).locators.head).toHaveAttribute('aria-expanded', 'true');
  await expect(tripDay(1).stop('Station at the Bridge')).toBeVisible();
  expect(await storedTrip()).toMatchObject({
    start: { name: 'Frankfurt' },
    list: [
      { text: 'Chain spray', group: 'Motorcycle', done: true },
      { text: 'Rain trousers', group: 'Clothes' },
    ],
    costs: { lines: [{ name: 'Motorway sticker', planned: { amount: 10.5, currency: 'EUR' } }] },
  });
});
