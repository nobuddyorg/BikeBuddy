import type { Page } from '@playwright/test';
import { expect, mockCollection, mockTour, staticTest } from '../fixtures/api-mocks';
import type { On } from '../fixtures/planner-journeys';
import { stopClock } from '../clock';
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
const HALF_A_DISC_PX = 13;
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

const JOURNEY = mockCollection({
  id: idOf(9),
  name: 'Four on the ridges',
  tourIds: RIDES.map(({ id }) => id),
});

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
  await on(page).places.do.showMap();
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

    // At the lower edge of the page, and Back takes it alone.
    const { height: ofPage } = page.viewportSize()!;
    const sheet = await boxOf(lineChooser());
    expect(sheet.y + sheet.height).toBeCloseTo(ofPage, 0);
    await page.goBack();
    await expect(lineChooser()).toBeHidden();
    await expect(on(page).map()).toBeVisible();
    await on(page).map.do.touchCentre({ below: 20 });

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

    await on(page).map.do.doubleTouchCentre();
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
    await expect(lineChooser.line(THERE).first()).toBeFocused();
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

staticTest.describe('many tours of a collection on one road', () => {
  const tours = Array.from({ length: 30 }, (_, index) => ({
    ...rideAt({ digit: 1, name: `Commute ${index + 1}`, latitude: 50 }),
    id: `commute-${index}`,
  }));
  const commutes = mockCollection({
    id: idOf(9),
    name: 'To work',
    tourIds: tours.map(({ id }) => id),
  });
  staticTest.use({ mockAccount: { tours, collections: [commutes] } });

  staticTest('no number hides behind another, but the chosen one', async ({ on, page }) => {
    const { collection, collections, map } = on(page);
    await page.goto('/');
    await collections.do.open(commutes.name);
    await expect(map()).toHaveAttribute('data-lines', '30');
    await map.do.settle();
    const shown = map.locators.discs.filter({ visible: true });

    const middles = await Promise.all(
      (await shown.all()).map(async (disc) => {
        const { x, width } = await boxOf(disc);
        return x + width / 2;
      }),
    );
    expect(middles.length).toBeGreaterThan(1);
    const sorted = [...middles].sort((one, other) => one - other);
    const gaps = sorted.slice(1).map((middle, index) => middle - sorted[index]);
    expect(Math.min(...gaps)).toBeGreaterThan(HALF_A_DISC_PX);

    await collection.locators.tours.last().click();
    await expect(shown.filter({ hasText: '30' })).toBeVisible();
  });
});

staticTest.describe('the lines of a collection', () => {
  staticTest.use({ mockAccount: { tours: RIDES, collections: [JOURNEY] } });

  async function openCollection(page: Page, on: On) {
    await page.goto('/');
    await on(page).collections.do.open(JOURNEY.name);
    await expect(on(page).map()).toHaveAttribute('data-lines', '4');
    return on(page).map.do.settle();
  }

  staticTest('a tap selects, a second opens the menu, beside lets go', async ({ on, page }) => {
    const { collection, detail, map, a11y } = on(page);
    const { tourMenu, status } = collection.locators;
    await openCollection(page, on);
    await expect(map.locators.discs).toHaveText(['1', '2', '3', '4']);

    await map.do.clickLine('south');
    await expect(map()).toHaveAttribute('data-selected-line', idOf(4));
    await expect(collection.tour(SOUTH)).toHaveAttribute('aria-pressed', 'true');
    await expect(status).toHaveText(`Tour 4, ${SOUTH}, 80 km`);
    await expect(tourMenu.root).toBeHidden();
    await a11y.check('selected line');

    // Later than a double click, which would zoom.
    await page.clock.install();
    await page.clock.runFor(PAST_DOUBLE_TAP_MS);
    await map.do.clickLine('south');
    await page.clock.runFor(PAST_DOUBLE_TAP_MS);
    await expect(tourMenu.root).toBeVisible();
    await expect(tourMenu.open).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(tourMenu.root).toBeHidden();
    await expect(map()).toHaveAttribute('data-selected-line', idOf(4));

    await map.do.clickCentre({ below: 40 });
    await page.clock.runFor(PAST_DOUBLE_TAP_MS);
    await expect(map()).toHaveAttribute('data-selected-line', '');
    await expect(collection.tour(SOUTH)).toHaveAttribute('aria-pressed', 'false');
    await expect(detail()).toBeHidden();
  });

  staticTest('the mouse on a row shows its line, and on a line its row', async ({ on, page }) => {
    const { collection, map } = on(page);
    const { discs } = map.locators;
    const { rows } = collection.locators;
    const zoom = await openCollection(page, on);
    await rows.first().click();
    await map.do.settle();
    await rows.nth(2).hover();
    await expect(map.locators.discMarkers.nth(2)).toContainClass('pointed');
    await expect(map.locators.discMarkers.nth(2)).not.toContainClass('dimmed');
    await expect(map()).toHaveAttribute('data-selected-line', idOf(1));
    expect(await map.do.settle()).toBe(zoom);
    await rows.nth(1).hover();
    await expect(map.locators.discMarkers.nth(1)).toContainClass('pointed');
    await expect(map.locators.discMarkers.nth(2)).not.toContainClass('pointed');

    await discs.nth(1).hover();
    await expect(rows.nth(1)).toContainClass('pointed');
    await expect(map.locators.discMarkers.nth(1)).toContainClass('dimmed');
    await map.do.hoverLine('south');
    await expect(rows.nth(3)).toContainClass('pointed');
    await expect(rows.nth(1)).not.toContainClass('pointed');
    await collection.locators.title.hover();
    await expect(rows.nth(3)).not.toContainClass('pointed');
  });

  staticTest.describe('with a finger', () => {
    staticTest.use({ hasTouch: true });

    staticTest('a row is only selected', async ({ on, page }) => {
      const { collection, map } = on(page);
      await openCollection(page, on);
      await collection.locators.rows.nth(2).tap();
      const third = map.locators.discMarkers.nth(2);
      await expect(third).toContainClass('selected');
      await expect(third).not.toContainClass('pointed');
    });
  });

  staticTest('a number belongs to its line, also where two meet', async ({ on, page }) => {
    await openCollection(page, on);

    await on(page).map.locators.discs.filter({ hasText: '3' }).click();

    await expect(on(page).map()).toHaveAttribute('data-selected-line', idOf(3));
    await expect(on(page).lineChooser()).toBeHidden();
  });

  staticTest('two lines ask which one, by number', async ({ on, page }) => {
    const { collection, lineChooser, map, a11y } = on(page);
    await openCollection(page, on);

    await map.do.clickCentre(CLEAR_OF_DISCS);
    await expect(lineChooser.locators.lines).toHaveText([
      `2${THERE}2 Jun 2026 · 40 km`,
      `3${BACK}3 Jun 2026 · 60 km`,
    ]);
    await a11y.check('line chooser of a collection');
    await lineChooser.do.choose(BACK);
    await expect(collection.tour(BACK)).toHaveAttribute('aria-pressed', 'true');

    // The selected one once more is its second tap.
    await map.do.clickCentre(CLEAR_OF_DISCS);
    await lineChooser.do.choose(BACK);
    await expect(collection.locators.tourMenu.open).toBeFocused();
  });

  staticTest('Back ends a question about its lines', async ({ on, page }) => {
    const { collection, lineChooser, map } = on(page);
    await openCollection(page, on);
    await map.do.clickCentre(CLEAR_OF_DISCS);
    await expect(lineChooser()).toBeVisible();

    await page.goBack();

    await expect(lineChooser()).toBeHidden();
    await expect(collection()).toBeVisible();

    await page.goBack();
    await expect(collection()).toBeHidden();
  });

  staticTest('Back at once after a second tap opens no menu', async ({ on, page }) => {
    const { collection, map } = on(page);
    await openCollection(page, on);
    await collection.tour(SOUTH).click();
    await expect(map()).toHaveAttribute('data-selected-line', idOf(4));
    const { x, y } = await map.do.lineSpot('south');
    await page.clock.install();
    await stopClock(page);
    await page.mouse.click(x, y);

    await page.goBack();
    await expect(collection()).toBeHidden();
    await page.clock.runFor(PAST_DOUBLE_TAP_MS);

    await expect(collection.locators.tourMenu.root).toBeHidden();
  });

  staticTest('Escape lets go, after what is in front', async ({ on, page }) => {
    const { collection, lineChooser, main, map, modal } = on(page);
    await openCollection(page, on);
    await collection.tour(NORTH).click();
    await expect(map()).toHaveAttribute('data-selected-line', idOf(1));
    await map.do.clickCentre(CLEAR_OF_DISCS);
    await expect(lineChooser()).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(lineChooser()).toBeHidden();
    await expect(map()).toHaveAttribute('data-selected-line', idOf(1));

    await main.do.openHelp();
    await page.keyboard.press('Escape');
    await expect(modal.help()).toBeHidden();
    await expect(map()).toHaveAttribute('data-selected-line', idOf(1));

    await page.keyboard.press('Escape');
    await expect(map()).toHaveAttribute('data-selected-line', '');
    await expect(collection()).toBeVisible();
  });

  staticTest('the map moves for a row, and only if it has to', async ({ on, page }) => {
    const { collection, lineChooser, map } = on(page);
    const overview = await openCollection(page, on);

    await collection.tour(NORTH).click();
    await expect(map()).toHaveAttribute('data-selected-line', idOf(1));
    expect(await map.do.settle()).toBe(overview);

    // Where the finger is, the rider sees the line.
    await map.do.zoomIn(2);
    const closer = await map.do.settle();
    await map.do.clickCentre(CLEAR_OF_DISCS);
    await lineChooser.do.choose(BACK);
    await expect(map()).toHaveAttribute('data-selected-line', idOf(3));
    expect(await map.do.settle()).toBe(closer);

    await collection.tour(NORTH).click();
    await expect(map()).not.toHaveAttribute('data-zoom', closer);
  });

  staticTest('a tour that was opened is still selected after it', async ({ on, page }) => {
    const { collection, detail, map } = on(page);
    await openCollection(page, on);
    await collection.do.openTourMenu(SOUTH);
    await collection.locators.tourMenu.open.click();
    await expect(detail.locators.name).toHaveText(SOUTH);
    await expect(map()).toHaveAttribute('data-lines', '0');

    await detail.do.close();

    await expect(map()).toHaveAttribute('data-selected-line', idOf(4));
    await expect(collection.tour(SOUTH)).toHaveAttribute('aria-pressed', 'true');
  });

  for (const forcedColors of ['none', 'active'] as const) {
    staticTest(`the numbers stand out, forced colours: ${forcedColors}`, async ({ on, page }) => {
      await page.emulateMedia({ forcedColors });
      await openCollection(page, on);
      await on(page).collection.tour(SOUTH).click();
      await expect(on(page).map()).toHaveAttribute('data-selected-line', idOf(4));

      for (const number of ['1', '2', '3', '4']) {
        const disc = on(page).map.locators.discs.filter({ hasText: number });
        const across = await luminancesAcross(disc, { margin: 0 });
        expect(contrastOf(Math.max(...across), Math.min(...across))).toBeGreaterThan(AA_NON_TEXT);
      }
    });
  }

  staticTest.describe('with less motion', () => {
    staticTest.use({ contextOptions: { reducedMotion: 'reduce' } });

    staticTest('the map jumps to the line', async ({ on, page }) => {
      const { collection, map } = on(page);
      await openCollection(page, on);
      await map.do.zoomIn(2);
      const closer = await map.do.settle();
      const animations = await page.evaluateHandle(() => {
        const seen: string[] = [];
        const element = document.querySelector('#map');
        new MutationObserver(() => seen.push('zooming')).observe(element!, {
          attributeFilter: ['data-zooming'],
        });
        return seen;
      });

      await collection.tour(NORTH).click();

      await expect(map()).not.toHaveAttribute('data-zoom', closer);
      expect(await animations.jsonValue()).toEqual([]);
    });
  });
});
