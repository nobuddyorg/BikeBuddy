import type { Page } from '@playwright/test';
import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { showCollectionLines } from '../fixtures/collection-lines';
import type { On } from '../fixtures/planner-journeys';
import { boxOf } from '../geometry';
import { contrastOf, luminancesAcross } from '../pixels';

// Which line a tap means: the one in reach, or what the rider then chooses from several.

const NORTH = 'Northern Ridge';
const THERE = 'Valley Road';
const BACK = 'Valley Road and back';
const SOUTH = 'Southern Ridge';

// A tap waits this long for a second one.
const PAST_DOUBLE_TAP_MS = 1000;
const MIN_TARGET_PX = 44;
// WCAG 1.4.11: what tells a line's number from the map.
const AA_NON_TEXT = 3;

const idOf = (digit: number) =>
  `${String(digit).repeat(8)}-1111-4111-8111-${String(digit).repeat(12)}`;

const rideAt = ({ digit, name, latitude }: { digit: number; name: string; latitude: number }) =>
  mockTour({
    id: idOf(digit),
    name,
    distance: 20 * digit,
    createdAt: `2026-06-0${digit}T08:00:00.000Z`,
    heatmapData: [
      [latitude, 8],
      [latitude, 9],
      [latitude, 10],
    ],
  });

// Two rides on one road through the middle of the map, and one far off on either side.
const RIDES = [
  rideAt({ digit: 1, name: NORTH, latitude: 50.6 }),
  rideAt({ digit: 2, name: THERE, latitude: 50.0045 }),
  rideAt({ digit: 3, name: BACK, latitude: 50.0045 }),
  rideAt({ digit: 4, name: SOUTH, latitude: 49.4 }),
];

// Numbers stand in the middle of the road.
const CLEAR_OF_DISCS = { right: 30 };

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true };

staticTest.use({ mockAccount: { tours: RIDES } });

async function showTours(page: Page, on: On) {
  await page.goto('/');
  await expect(on(page).map()).toHaveAttribute('data-route-lines', '4');
  await on(page).map.do.settle();
}

async function showToursOnPhone(page: Page, on: On) {
  await page.goto('/');
  await on(page).main.do.openMobileMap();
  await expect(on(page).map()).toHaveAttribute('data-route-lines', '4');
  await on(page).map.do.settle();
}

staticTest.describe('all tours, with a finger', () => {
  staticTest.use(PHONE);

  staticTest('a tap in reach of one line opens its tour', async ({ on, page }) => {
    await showToursOnPhone(page, on);

    await on(page).map.do.touchLine('south');

    await expect(on(page).detail.locators.name).toHaveText(SOUTH);
    await expect(on(page).lineChooser()).toBeHidden();
  });

  staticTest('a tap on two lines asks which one', async ({ on, page }) => {
    const { lineChooser, detail, a11y } = on(page);
    await showToursOnPhone(page, on);

    // A finger is not a needle: still in reach.
    await on(page).map.do.touchCentre({ below: 20 });

    await expect(lineChooser()).toBeVisible();
    await expect(lineChooser()).toHaveRole('dialog');
    await expect(lineChooser()).toHaveAccessibleName('2 lines here');
    await expect(lineChooser.locators.lines).toHaveText([
      `${THERE}2 Jun 2026 · 40 km`,
      `${BACK}3 Jun 2026 · 60 km`,
    ]);
    await expect(detail()).toBeHidden();
    const { height } = await boxOf(lineChooser.line(BACK));
    expect(height).toBeGreaterThanOrEqual(MIN_TARGET_PX);
    await a11y.check('line chooser on a phone');

    await lineChooser.do.choose(BACK);

    await expect(detail.locators.name).toHaveText(BACK);
    await expect(lineChooser()).toBeHidden();
  });

  staticTest('a tap beside the chooser closes it and opens nothing', async ({ on, page }) => {
    await showToursOnPhone(page, on);
    await on(page).map.do.touchCentre();
    await expect(on(page).lineChooser()).toBeVisible();

    await on(page).map.do.touchCentre({ below: -60 });

    await expect(on(page).lineChooser()).toBeHidden();
    await expect(on(page).detail()).toBeHidden();
  });

  staticTest('a double tap on two lines zooms in and asks nothing', async ({ on, page }) => {
    await showToursOnPhone(page, on);
    const overview = Number(await on(page).map.do.settle());
    await page.clock.install();

    await on(page).map.do.touchCentre();
    await on(page).map.do.touchCentre();
    await page.clock.runFor(PAST_DOUBLE_TAP_MS);

    await expect(on(page).map()).toHaveAttribute('data-zoom', String(overview + 1));
    await expect(on(page).lineChooser()).toBeHidden();
  });
});

staticTest('a mouse has to be closer to a line than a finger', async ({ on, page }) => {
  await showTours(page, on);
  await page.clock.install();

  await on(page).map.do.clickCentre({ below: 20 });
  await page.clock.runFor(PAST_DOUBLE_TAP_MS);
  await expect(on(page).lineChooser()).toBeHidden();

  await on(page).map.do.clickCentre({ below: 5 });
  await page.clock.runFor(PAST_DOUBLE_TAP_MS);
  await expect(on(page).lineChooser()).toBeVisible();
});

staticTest.describe('without a pointer', () => {
  staticTest('the lines at the map centre are chosen by keyboard', async ({ on, page }) => {
    const { lineChooser, map, detail, a11y } = on(page);
    const { openAtCentre } = lineChooser.locators;
    await showTours(page, on);

    await map().focus();
    await page.keyboard.press('Shift+Tab');
    await expect(openAtCentre).toBeFocused();
    await expect(openAtCentre).toBeInViewport();
    await a11y.check('lines at the map centre');

    await page.keyboard.press('Enter');
    await expect(lineChooser.line(THERE).first()).toBeFocused();
    await a11y.check('line chooser by keyboard');

    await page.keyboard.press('Escape');
    await expect(lineChooser()).toBeHidden();
    await expect(openAtCentre).toBeFocused();

    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');

    await expect(detail.locators.name).toHaveText(BACK);
  });

  staticTest('it says when there is no line, and is gone with the lines', async ({ on, page }) => {
    const { lineChooser, map, planner } = on(page);
    await showTours(page, on);
    await map().focus();
    await page.keyboard.press('ArrowDown');
    await map.do.settle();

    await lineChooser.locators.openAtCentre.focus();
    await page.keyboard.press('Enter');

    await expect(on(page).main.locators.toasts).toHaveText('No line here.');
    await expect(lineChooser()).toBeHidden();

    await planner.do.open();
    await expect(lineChooser.locators.openAtCentre).toBeHidden();
  });

  staticTest('leaving the chooser with Tab closes it', async ({ on, page }) => {
    const { lineChooser } = on(page);
    await showTours(page, on);
    await lineChooser.locators.openAtCentre.focus();
    await page.keyboard.press('Enter');
    await expect(lineChooser.line(THERE).first()).toBeFocused();

    await page.keyboard.press('Shift+Tab');

    await expect(lineChooser()).toBeHidden();
  });
});

staticTest.describe('eight rides on one road', () => {
  staticTest.use({
    mockAccount: {
      tours: Array.from({ length: 8 }, (_, index) =>
        rideAt({ digit: index + 1, name: `Ride ${index + 1}`, latitude: 50 }),
      ),
    },
  });

  staticTest('the chooser starts with six and shows all', async ({ on, page }) => {
    const { lineChooser } = on(page);
    await page.goto('/');
    await expect(on(page).map()).toHaveAttribute('data-route-lines', '8');

    await on(page).map.do.clickCentre();

    await expect(lineChooser.locators.title).toHaveText('8 lines here');
    await expect(lineChooser.locators.lines).toHaveCount(6);
    await expect(lineChooser.locators.showAll).toHaveText('Show all 8');

    await lineChooser.do.showAll();

    await expect(lineChooser.locators.lines).toHaveCount(8);
    await expect(lineChooser.locators.lines.nth(6)).toBeFocused();
    await expect(lineChooser.locators.showAll).toBeHidden();
    const map = await boxOf(on(page).map());
    const chooser = await boxOf(lineChooser());
    expect(chooser.y).toBeGreaterThanOrEqual(map.y);
    expect(chooser.y + chooser.height).toBeLessThanOrEqual(map.y + map.height);
  });
});

staticTest.describe('the lines of a collection', () => {
  staticTest('a tap selects, a second asks for the menu, beside lets go', async ({ on, page }) => {
    const map = on(page).map();
    await showTours(page, on);
    const { menus } = await showCollectionLines(page, RIDES);
    await expect(map).toHaveAttribute('data-lines', '4');
    await expect(on(page).map.locators.discs).toHaveText(['1', '2', '3', '4']);

    await on(page).map.do.clickLine('south');
    await expect(map).toHaveAttribute('data-selected-line', idOf(4));
    expect(menus).toEqual([]);
    await on(page).a11y.check('selected line');

    // Later than a double click, which would zoom.
    await page.clock.install();
    await page.clock.runFor(PAST_DOUBLE_TAP_MS);
    await on(page).map.do.clickLine('south');
    await page.clock.runFor(PAST_DOUBLE_TAP_MS);
    await expect.poll(() => menus).toEqual([idOf(4)]);

    await on(page).map.do.clickCentre({ below: 40 });
    await page.clock.runFor(PAST_DOUBLE_TAP_MS);
    await expect(map).toHaveAttribute('data-selected-line', '');
    await expect(on(page).detail()).toBeHidden();
  });

  staticTest('a number belongs to its line, also where two meet', async ({ on, page }) => {
    await showTours(page, on);
    await showCollectionLines(page, RIDES);

    await on(page).map.locators.discs.filter({ hasText: '3' }).click();

    await expect(on(page).map()).toHaveAttribute('data-selected-line', idOf(3));
    await expect(on(page).lineChooser()).toBeHidden();
  });

  staticTest('two lines ask which one, by number', async ({ on, page }) => {
    const { lineChooser } = on(page);
    await showTours(page, on);
    const { menus } = await showCollectionLines(page, RIDES);

    await on(page).map.do.clickCentre(CLEAR_OF_DISCS);
    await expect(lineChooser.locators.lines).toHaveText([
      `2${THERE}2 Jun 2026 · 40 km`,
      `3${BACK}3 Jun 2026 · 60 km`,
    ]);
    await on(page).a11y.check('line chooser of a collection');
    await lineChooser.do.choose(BACK);
    await expect(on(page).map()).toHaveAttribute('data-selected-line', idOf(3));

    // The selected one once more is its second tap.
    await on(page).map.do.clickCentre(CLEAR_OF_DISCS);
    await lineChooser.do.choose(BACK);
    await expect.poll(() => menus).toEqual([idOf(3)]);
  });

  staticTest('Escape lets go, after the chooser in front', async ({ on, page }) => {
    const map = on(page).map();
    await showTours(page, on);
    const { pressRow } = await showCollectionLines(page, RIDES);
    await pressRow(idOf(1));
    await expect(map).toHaveAttribute('data-selected-line', idOf(1));
    await on(page).map.do.clickCentre(CLEAR_OF_DISCS);
    await expect(on(page).lineChooser()).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(on(page).lineChooser()).toBeHidden();
    await expect(map).toHaveAttribute('data-selected-line', idOf(1));

    await on(page).main.do.openHelp();
    await page.keyboard.press('Escape');
    await expect(on(page).modal.help()).toBeHidden();
    await expect(map).toHaveAttribute('data-selected-line', idOf(1));

    await page.keyboard.press('Escape');
    await expect(map).toHaveAttribute('data-selected-line', '');
  });

  staticTest('the map moves for a row, and only if it has to', async ({ on, page }) => {
    const map = on(page).map();
    await showTours(page, on);
    const { pressRow } = await showCollectionLines(page, RIDES);
    const overview = await on(page).map.do.settle();

    await pressRow(idOf(1));
    expect(await on(page).map.do.settle()).toBe(overview);

    // Where the finger is, the rider sees the line.
    await on(page).map.do.zoomIn(2);
    const closer = await on(page).map.do.settle();
    await on(page).map.do.clickCentre(CLEAR_OF_DISCS);
    await on(page).lineChooser.do.choose(BACK);
    await expect(map).toHaveAttribute('data-selected-line', idOf(3));
    expect(await on(page).map.do.settle()).toBe(closer);

    // One line fits a level closer than all four.
    await pressRow(idOf(1));
    await expect(map).toHaveAttribute('data-zoom', String(Number(overview) + 1));
  });

  for (const forcedColors of ['none', 'active'] as const) {
    staticTest(`the numbers stand out, forced colours: ${forcedColors}`, async ({ on, page }) => {
      await page.emulateMedia({ forcedColors });
      await showTours(page, on);
      const { pressRow } = await showCollectionLines(page, RIDES);
      await pressRow(idOf(4));

      for (const disc of await on(page).map.locators.discs.locator('span').all()) {
        const across = await luminancesAcross(disc, { margin: 0 });
        expect(contrastOf(Math.max(...across), Math.min(...across))).toBeGreaterThan(AA_NON_TEXT);
      }
    });
  }

  staticTest.describe('with less motion', () => {
    staticTest.use({ contextOptions: { reducedMotion: 'reduce' } });

    staticTest('the map jumps to the line', async ({ on, page }) => {
      await showTours(page, on);
      const { pressRow } = await showCollectionLines(page, RIDES);
      await on(page).map.do.zoomIn(2);
      const closer = Number(await on(page).map.do.settle());
      const animations = await page.evaluateHandle(() => {
        const seen: string[] = [];
        const element = document.querySelector('#map');
        new MutationObserver(() => seen.push('zooming')).observe(element!, {
          attributeFilter: ['data-zooming'],
        });
        return seen;
      });

      await pressRow(idOf(1));

      await expect(on(page).map()).toHaveAttribute('data-zoom', String(closer - 1));
      expect(await animations.jsonValue()).toEqual([]);
    });
  });
});
