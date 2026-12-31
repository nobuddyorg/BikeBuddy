import type { Locator } from '@playwright/test';
import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { contrastOf, luminancesAcross } from '../pixels';

// The palette's values and contrast are pinned by frontend/test/contrast.test.js.

staticTest.describe('system dark/light mode', () => {
  staticTest('light OS preference renders light map tiles', async ({ on, page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');

    await expect(on(page).map()).toHaveAttribute('data-tiles', 'light');
    await expect(on(page).map.locators.tiles).toHaveCSS('filter', 'none');
    await on(page).a11y.check('light theme');
  });

  staticTest('dark OS preference renders dark map tiles', async ({ on, page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');

    await expect(on(page).map()).toHaveAttribute('data-tiles', 'dark');
    // The e2e basemap is a blank tile, so the applied filter is all that can be asserted here;
    // the water it leaves blue is pinned against the OSM palette in frontend/test/darkTiles.
    await expect(on(page).map.locators.tiles).toHaveCSS('filter', /invert\(1\)/);
    await on(page).a11y.check('dark theme');
  });

  staticTest('switching the OS theme live updates both CSS and map tiles', async ({ on, page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await expect(on(page).map()).toHaveAttribute('data-tiles', 'light');
    const lightBackground = await on(page)
      .main()
      .evaluate((body) => getComputedStyle(body).backgroundColor);

    await page.emulateMedia({ colorScheme: 'dark' });

    await expect(on(page).main()).not.toHaveCSS('background-color', lightBackground);
    await expect(on(page).map()).toHaveAttribute('data-tiles', 'dark');
  });
});

staticTest.describe("the browser's own controls", () => {
  // WCAG 1.4.11, for the parts that make a control recognizable.
  const AA_NON_TEXT = 3;
  const CALENDAR_ICON_PX = 36;

  staticTest.use({
    mockAccount: {
      tours: [
        mockTour({
          id: '11111111-1111-4111-8111-111111111111',
          name: 'Morning Loop',
          heatmapData: [
            [48.5, 10.5],
            [48.51, 10.51],
          ],
        }),
      ],
    },
  });

  /** An empty checkbox: how bright it is inside, and how well its edge shows on what is around it. */
  const look = async (checkbox: Locator) => {
    await expect(checkbox).not.toBeChecked();
    const row = await luminancesAcross(checkbox, { margin: 3 });
    const inside = row[Math.floor(row.length / 2)];
    return { inside, edge: Math.max(...row.map((luminance) => contrastOf(luminance, row[0]))) };
  };

  for (const { colorScheme, darkest, brightest } of [
    { colorScheme: 'light', darkest: 0.8, brightest: 1 },
    { colorScheme: 'dark', darkest: 0, brightest: 0.2 },
  ] as const) {
    staticTest(`empty checkboxes are ${colorScheme}, with an edge`, async ({ on, page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto('/');
      await on(page).list.do.enterSelectMode();

      const row = await look(on(page).list.row('Morning Loop').locators.checkbox);
      await on(page).planner.do.open();
      await on(page).planner.do.openOptions();
      const roundTrip = await look(on(page).planner.locators.roundTrip);

      for (const [name, { inside, edge }] of Object.entries({ row, roundTrip })) {
        expect.soft(inside, `${name}: inside`).toBeGreaterThanOrEqual(darkest);
        expect.soft(inside, `${name}: inside`).toBeLessThanOrEqual(brightest);
        expect.soft(edge, `${name}: edge`).toBeGreaterThanOrEqual(AA_NON_TEXT);
      }
    });

    staticTest(`the calendar icon shows on the ${colorScheme} field`, async ({ on, page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto('/');
      await on(page).list.row('Morning Loop').do.click();
      await on(page).detail.do.openEdit();

      const { date } = on(page).modal.edit.locators;
      await expect(date).toBeVisible();
      const icon = (await luminancesAcross(date, { margin: 0 })).slice(-CALENDAR_ICON_PX);

      expect(contrastOf(Math.max(...icon), Math.min(...icon))).toBeGreaterThanOrEqual(AA_NON_TEXT);
    });
  }
});
