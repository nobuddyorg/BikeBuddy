import type { Locator } from '@playwright/test';
import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { account, openAlps, RHINE } from '../fixtures/collection-journeys';
import { boxOf } from '../geometry';

// The rider decides how much of a phone's screen the map takes above a list.

const PHONE = { width: 390, height: 844 };
staticTest.use({ mockAccount: account(), viewport: PHONE, hasTouch: true });

const heightOf = (root: Locator) =>
  root.evaluate((map) => Math.round(map.getBoundingClientRect().height));

staticTest('the map grows and shrinks with its grip, and stays so', async ({ on, page }) => {
  await openAlps(page, on);
  const { a11y, collection, map } = on(page);
  const { grip } = map.locators.buttons;
  await expect(grip).toHaveAccessibleName('Map height: normal');
  const normal = await heightOf(map());
  await map.do.settle();
  const zoom = Number(await map().getAttribute('data-zoom'));

  await grip.tap();
  await expect(grip).toHaveAccessibleName('Map height: large');
  await expect(grip).toHaveAttribute('title', 'Map height: large');
  expect(await heightOf(map())).toBeGreaterThan(normal + 100);
  // All lines are shown in the room there is now.
  await expect
    .poll(async () => Number(await map().getAttribute('data-zoom')))
    .toBeGreaterThan(zoom);
  await a11y.check('a collection below a large map');

  await grip.press('Home');
  await expect(grip).toHaveAccessibleName('Map height: small');
  const small = await heightOf(map());
  expect(small).toBeLessThan(normal - 50);

  // A drag stops at the nearest of the three, and is no tap.
  const { x, y, width, height } = await boxOf(grip);
  expect(height).toBeGreaterThanOrEqual(32);
  const middle = { x: x + width / 2, y: y + height / 2 };
  const rootStyle = () => page.evaluate(() => document.documentElement.style.cssText);
  const styleBefore = await rootStyle();
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x, middle.y + normal - small - 20, { steps: 4 });
  expect(await heightOf(map())).toBe(normal - 20);
  // A property of the root would restyle the whole page at each move.
  expect(await rootStyle()).toBe(styleBefore);
  await page.mouse.up();
  await expect(grip).toHaveAccessibleName('Map height: normal');
  expect(await heightOf(map())).toBe(normal);

  await grip.press('End');
  await page.reload();
  await expect(collection.locators.tours).toHaveCount(3);
  await expect(grip).toHaveAccessibleName('Map height: large');
});

staticTest('one height is kept for a collection and a tour', async ({ on, page }) => {
  await openAlps(page, on);
  const { detail, list, map, places } = on(page);
  const { grip } = map.locators.buttons;
  await grip.press('End');
  const large = await heightOf(map());
  await page.goBack();
  await places.do.showTours();
  await list.row(RHINE.name).do.click();

  await expect(grip).toHaveAccessibleName('Map height: large');
  expect(await heightOf(map())).toBe(large);

  // The map stays below the head of the tour while its text scrolls beneath.
  const { y } = await boxOf(map());
  await detail.do.scrollWithWheel(300);
  expect((await boxOf(map())).y).toBe(y);

  await grip.press('Home');
  const small = await heightOf(map());
  expect(small).toBeLessThan(large - 100);
  await page.goBack();
  await openAlps(page, on);
  expect(await heightOf(map())).toBe(small);
});

staticTest.describe('a tour fills its map', () => {
  const EAST = mockTour({
    id: '11111111-1111-4111-8111-111111111111',
    name: 'From west to east',
    heatmapData: [
      [48.1, 7.2],
      [48.3, 8],
    ],
  });
  const NORTH = mockTour({
    id: '22222222-2222-4222-8222-222222222222',
    name: 'From south to north',
    heatmapData: [
      [48, 7.2],
      [48.42, 7.3],
    ],
  });
  staticTest.use({ mockAccount: { tours: [EAST, NORTH] } });

  staticTest('clear of the buttons, and again enlarged', async ({ on, page }) => {
    const { list, main, map } = on(page);
    await page.goto('/');
    await list.row(EAST.name).do.click();
    const zoom = Number(await map.do.settle());
    const drawnOn = await boxOf(map());
    const north = await map.do.lineSpot('north');
    const south = await map.do.lineSpot('south');
    expect(north.y).toBeGreaterThanOrEqual(drawnOn.y + 54);
    expect(south.y).toBeLessThanOrEqual(drawnOn.y + drawnOn.height - 18);

    await main.locators.buttons.mapExpand.click();
    await expect.poll(async () => Number(await map.do.settle())).toBeGreaterThanOrEqual(zoom);
    const enlarged = await boxOf(map());
    const middle = (spots: { y: number }[]) => (spots[0].y + spots[1].y) / 2;
    expect(middle([await map.do.lineSpot('north'), await map.do.lineSpot('south')])).toBeCloseTo(
      enlarged.y + (enlarged.height + 56 - 20) / 2,
      -1,
    );

    await page.goBack();
    await expect.poll(async () => Number(await map.do.settle())).toBe(zoom);
    expect((await map.do.lineSpot('north')).y).toBeCloseTo(north.y, -1);
  });

  staticTest('up to its edge where it fits between the buttons', async ({ on, page }) => {
    const { list, map } = on(page);
    await page.goto('/');
    await list.row(NORTH.name).do.click();
    await map.do.settle();
    const { height } = await boxOf(map());
    const [north, south] = [await map.do.lineSpot('north'), await map.do.lineSpot('south')];
    expect(south.y - north.y).toBeGreaterThan(height * 0.7);
  });
});
