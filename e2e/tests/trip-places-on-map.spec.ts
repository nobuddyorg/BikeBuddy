import { expect, staticTest } from '../fixtures/api-mocks';
import { english } from '../fixtures/collection-journeys';
import { gate, PLACES_URL, type On } from '../fixtures/planner-journeys';
import { accountWith, openTrip } from '../fixtures/trip-journeys';
import { WEEKEND } from '../fixtures/trips';
import { boxOf } from '../geometry';

// The dialogs that ask for a place of an open trip: beside the map from 1100 pixels, with what they
// find as pins on it.

staticTest.use({ mockAccount: accountWith(WEEKEND) });

staticTest.describe('beside the map', () => {
  staticTest.use({ viewport: { width: 1440, height: 900 } });

  staticTest('hotels nearby are pins, and a row lifts its own', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { a11y, moveNight, tripMap } = on(page);
    const { found } = tripMap.locators;
    await moveNight.do.open(2);
    await expect(moveNight.locators.box).toBeVisible();
    const { x, width } = await boxOf(moveNight.locators.box);
    expect(x + width).toBeLessThanOrEqual((await boxOf(tripMap())).x);
    await expect(found).toHaveCount(0);

    await moveNight.locators.buttons.nearby.click();
    await expect(found).toHaveCount(3);
    await moveNight.locators.places.nth(1).hover();
    await expect(found.nth(1)).toHaveAttribute('data-selected', 'true');
    await expect(found.nth(1)).toContainText('Inn on the Pass');
    await a11y.check('places found beside the map');
    await moveNight.locators.places.nth(2).hover();
    await expect(found.nth(1)).toHaveAttribute('data-selected', 'false');
    await expect(found.nth(2)).toHaveAttribute('data-selected', 'true');

    await moveNight.do.searchFor('Rüdesheim');
    await expect(found).toHaveCount(2);
    await expect(found.first()).toBeInViewport();
    await moveNight.do.close();
    await expect(found).toHaveCount(0);
  });

  staticTest('a night that is pushed takes its pin along', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { moveNight, trip, tripMap } = on(page);
    const { found } = tripMap.locators;
    await moveNight.do.open(1);
    await moveNight.locators.buttons.push.click();
    await expect(found).toHaveCount(1);
    const before = await boxOf(found);
    await moveNight.do.pushTo(150);
    await expect.poll(async () => (await boxOf(found)).y).not.toBe(before.y);
    await moveNight.locators.buttons.sleepHere.click();
    await expect(moveNight()).toBeHidden();
    await expect(found).toHaveCount(0);

    await trip.dayHead(2).click();
    await on(page).tripDay(2).locators.addStop.click();
    await trip.locators.place.input.fill('Rüdesheim');
    await trip.locators.place.input.press('Enter');
    await expect(found).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(trip.locators.place.root).toBeHidden();
    await expect(found).toHaveCount(0);
  });

  for (const { asked, ask } of [
    {
      asked: 'the hotels nearby',
      ask: async ({ moveNight }) => {
        await moveNight.do.open(2);
        await moveNight.locators.buttons.nearby.click();
      },
    },
    {
      asked: 'where to sleep',
      ask: async ({ moveNight }) => {
        await moveNight.do.open(2);
        await moveNight.do.searchFor('Rüdesheim');
      },
    },
    {
      asked: 'one more stop',
      ask: async ({ trip, tripDay }) => {
        await tripDay(2).do.toggle();
        await tripDay(2).locators.addStop.click();
        await trip.locators.place.input.fill('Rüdesheim');
        await trip.locators.place.input.press('Enter');
      },
    },
  ] satisfies { asked: string; ask: (app: ReturnType<On>) => Promise<void> }[]) {
    staticTest(`${asked}: an answer after closing draws nothing`, async ({ on, page }) => {
      const answer = gate();
      await page.route(PLACES_URL, async (route) => {
        await answer.opened;
        return route.fallback();
      });
      await openTrip(page, { on, trip: WEEKEND });
      const { map, moveNight, trip, tripMap } = on(page);
      const sent = page.waitForRequest(PLACES_URL);
      await ask(on(page));
      await sent;
      await page.keyboard.press('Escape');
      await expect(moveNight()).toBeHidden();
      await expect(trip.locators.place.root).toBeHidden();

      const late = page.waitForResponse(PLACES_URL);
      answer.open();
      await (await late).finished();
      await map.do.settle();

      await expect(tripMap.locators.found).toHaveCount(0);
    });
  }

  staticTest('places on the way are pins from the slider on', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    const { onTheWay, tripDay, tripMap } = on(page);
    const { found } = tripMap.locators;
    await tripDay(1).do.toggle();
    await tripDay(1).do.choose('nearby');
    await expect(found).toHaveCount(1);
    await onTheWay.do.search(english['nearby.food']);
    await expect(onTheWay.locators.places).toHaveCount(2);
    await expect(found).toHaveCount(2);
    await onTheWay.locators.places.first().hover();
    await expect(found.first()).toHaveAttribute('data-selected', 'true');
    await onTheWay.do.close();
    await expect(found).toHaveCount(0);
  });
});

for (const { name, width } of [
  { name: 'in the middle of a smaller window', width: 1000 },
  { name: 'on a phone', width: 390 },
]) {
  staticTest(`${name} the dialog covers the map, and draws nothing there`, async ({ on, page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openTrip(page, { on, trip: WEEKEND });
    const { moveNight, tripMap } = on(page);
    await moveNight.do.open(2);
    await expect(moveNight.locators.box).toBeVisible();
    const box = await boxOf(moveNight.locators.box);
    expect(box.x + box.width / 2).toBeCloseTo(width / 2, 0);
    await moveNight.locators.buttons.nearby.click();
    await expect(moveNight.locators.places).toHaveCount(3);
    await expect(tripMap.locators.found).toHaveCount(0);
  });
}
