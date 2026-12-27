import type { Page } from '@playwright/test';
import { expect, staticTest } from '../fixtures/api-mocks';
import { account, openAlps } from '../fixtures/collection-journeys';

// The rider decides how much of a phone's screen the map takes above a list.

const PHONE = { width: 390, height: 844 };
staticTest.use({ mockAccount: account(), viewport: PHONE, hasTouch: true });

const heightOf = (page: Page) =>
  page.locator('#map').evaluate((map) => Math.round(map.getBoundingClientRect().height));

staticTest('the map grows and shrinks with its grip, and stays so', async ({ on, page }) => {
  await openAlps(page, on);
  const { a11y, collection, map } = on(page);
  const { grip } = map.locators.buttons;
  await expect(grip).toHaveAccessibleName('Map height: normal');
  const normal = await heightOf(page);
  await map.do.settle();
  const zoom = Number(await map().getAttribute('data-zoom'));

  await grip.tap();
  await expect(grip).toHaveAccessibleName('Map height: large');
  expect(await heightOf(page)).toBeGreaterThan(normal + 100);
  // All lines are shown in the room there is now.
  await expect
    .poll(async () => Number(await map().getAttribute('data-zoom')))
    .toBeGreaterThan(zoom);
  await a11y.check('a collection below a large map');

  await grip.press('Home');
  await expect(grip).toHaveAccessibleName('Map height: small');
  const small = await heightOf(page);
  expect(small).toBeLessThan(normal - 50);

  // A drag stops at the nearest of the three, and is no tap.
  const { x, y, width, height } = (await grip.boundingBox())!;
  const middle = { x: x + width / 2, y: y + height / 2 };
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x, middle.y + normal - small - 20, { steps: 4 });
  expect(await heightOf(page)).toBe(normal - 20);
  await page.mouse.up();
  await expect(grip).toHaveAccessibleName('Map height: normal');
  expect(await heightOf(page)).toBe(normal);

  await grip.press('End');
  await page.reload();
  await expect(collection.locators.tours).toHaveCount(3);
  await expect(grip).toHaveAccessibleName('Map height: large');
});
