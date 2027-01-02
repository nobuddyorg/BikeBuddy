import type { Locator } from '@playwright/test';
import { expect, staticTest } from '../fixtures/api-mocks';
import { account, openAlps } from '../fixtures/collection-journeys';
import { accountWith, openTrip } from '../fixtures/trip-journeys';
import { TWELVE_DAYS } from '../fixtures/trips';
import { boxOf } from '../geometry';

// What only a mouse, a keyboard and a printer see: hovering, the focus and paper.

staticTest.use({ mockAccount: account(), viewport: { width: 1280, height: 720 } });

const styleOf = (element: Locator, property: string) =>
  element.evaluate((node, name) => getComputedStyle(node).getPropertyValue(name), property);

/** The property under the pointer and without it. */
async function hovered(
  element: Locator,
  { property, of = element }: { property: string; of?: Locator },
) {
  await element.page().mouse.move(0, 0);
  const before = await styleOf(of, property);
  await element.hover();
  return { before, under: await styleOf(of, property) };
}

staticTest('what can be clicked answers to the pointer', async ({ on, page }) => {
  await page.goto('/');
  const { collection, collections, map, places, search } = on(page);
  const filter = search.locators.filters.first();
  for (const [element, of] of [
    [map.locators.pins.toggle, map.locators.pins.toggle],
    [filter, filter.locator('..')],
  ]) {
    const { before, under } = await hovered(element, { property: 'background-color', of });
    expect(under).not.toBe(before);
  }
  await map.do.showPins();
  const chosen = await hovered(map.locators.pins.toggle, { property: 'background-color' });
  expect(chosen.under).toBe(chosen.before);

  await places.do.showCollections();
  const card = await hovered(collections.locators.cards.first(), { property: 'outline-style' });
  expect(card).toEqual({ before: 'none', under: 'solid' });
  await openAlps(page, on);
  const { buttons, photos, stars } = collection.locators;
  const word = await hovered(buttons.add, { property: 'color' });
  expect(word.under).not.toBe(word.before);
  const photo = await hovered(photos.last(), { property: 'outline-style' });
  expect(photo).toEqual({ before: 'none', under: 'solid' });
  const star = await hovered(stars.first(), {
    property: 'background-color',
    of: stars.first().locator('svg'),
  });
  expect(star.under).not.toBe(star.before);
});

for (const colorScheme of ['dark', 'light'] as const) {
  staticTest(`the focus is seen on what is chosen, in ${colorScheme}`, async ({ on, page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    const { map, tabs } = on(page);
    const [text, primary] = await page.evaluate(() => {
      const probe = document.createElement('i');
      document.body.append(probe);
      return ['--color-text', '--color-primary'].map((name) => {
        probe.style.color = `var(${name})`;
        return getComputedStyle(probe).color;
      });
    });
    await tabs.locators.done.press('Tab');
    await tabs.locators.done.focus();
    expect(await styleOf(tabs.locators.done, 'outline-color')).toBe(text);
    const { toggle, toggleInput } = map.locators.pins;
    await toggleInput.focus();
    expect(await styleOf(toggle, 'outline-color')).toBe(primary);
    await toggleInput.press(' ');
    await expect(toggleInput).toBeChecked();
    expect(await styleOf(toggle, 'outline-color')).toBe(text);
  });
}

staticTest.describe('printed', () => {
  staticTest.use({ mockAccount: accountWith(TWELVE_DAYS) });

  staticTest('an open trip is there with all its days', async ({ on, page }) => {
    await openTrip(page, { on, trip: TWELVE_DAYS });
    const { main, map, places, trip } = on(page);
    await expect(main.locators.sidebar).toBeHidden();
    await page.emulateMedia({ media: 'print' });
    await expect(places()).toBeHidden();
    await expect(map.locators.pane).toBeHidden();
    const { height } = await boxOf(trip());
    expect(height).toBeGreaterThan(720);
    expect(
      await trip().evaluate((panel: HTMLElement) => panel.scrollHeight - panel.clientHeight),
    ).toBe(0);
    const lastDay = await boxOf(trip.locators.days.last());
    expect(lastDay.y + lastDay.height).toBeLessThan(height);
  });

  staticTest('it has no map on a sheet with margins either', async ({ on, page }) => {
    await openTrip(page, { on, trip: TWELVE_DAYS });
    const { map, trip } = on(page);
    await page.emulateMedia({ media: 'print' });

    // A4 without the 10 mm at either side.
    await page.setViewportSize({ width: 718, height: 1047 });

    await expect(map.locators.pane).toBeHidden();
    expect((await boxOf(trip())).y).toBe(0);
    // Else its head would be on every sheet.
    await trip.locators.days.last().scrollIntoViewIfNeeded();
    await expect(trip.locators.title).not.toBeInViewport();
  });

  staticTest('it can be read when the theme is dark', async ({ on, page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openTrip(page, { on, trip: TWELVE_DAYS });
    await on(page).tripDay(2).do.toggle();

    await page.emulateMedia({ media: 'print', colorScheme: 'dark' });

    await on(page).a11y.check('a printed trip in the dark theme');
    // What is left of the last sheet.
    expect(await styleOf(page.locator('html'), 'background-color')).toBe('rgb(255, 255, 255)');
  });
});
