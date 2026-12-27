import type { Page } from '@playwright/test';
import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { planRoute, type On } from '../fixtures/planner-journeys';
import { takesEveryTap } from '../geometry';

// A turned phone crosses between the phone and the desktop layout; the map goes along with it.

const PORTRAIT = { width: 390, height: 844 };
const LANDSCAPE = { width: 844, height: 390 };
// Wide enough to show the list, and so the planner's button, beside an open tour.
const TABLET_LANDSCAPE = { width: 1133, height: 744 };

staticTest.use({
  viewport: PORTRAIT,
  mockAccount: {
    tours: [
      mockTour({
        id: '11111111-1111-4111-8111-111111111111',
        name: 'North Loop',
        createdAt: '2026-07-02T00:00:00.000Z',
        heatmapData: [
          [53.0, 9.0],
          [53.2, 9.2],
        ],
      }),
      mockTour({
        id: '22222222-2222-4222-8222-222222222222',
        name: 'South Loop',
        heatmapData: [
          [47.5, 11.0],
          [47.6, 11.2],
        ],
      }),
    ],
  },
});

async function expectRoutesOnMap(page: Page, on: On, count: number) {
  await expect(on(page).map()).toBeVisible();
  await expect(on(page).map()).toHaveAttribute('data-route-lines', String(count));
}

for (const [from, to] of [
  [PORTRAIT, LANDSCAPE],
  [LANDSCAPE, PORTRAIT],
]) {
  staticTest(`turning a phone ${from.width} px wide closes its menu`, async ({ on, page }) => {
    const { list, map, menuSheet } = on(page);
    const { sortMenu, sortOptions } = { ...list.locators, ...list.locators.buttons };
    const { button, menu } = map.locators.lineStyle;
    await page.setViewportSize(from);
    await page.goto('/');
    await sortMenu.click();
    await expect(sortOptions.first()).toBeVisible();
    await page.setViewportSize(to);
    await expect(sortOptions.first()).toBeHidden();
    await expect(menuSheet()).toBeHidden();
    await expect(sortMenu).toBeFocused();

    await list.row('South Loop').do.click();
    await button.click();
    await expect(menu).toBeVisible();
    await page.setViewportSize(from);
    await expect(menu).toBeHidden();
    await expect(on(page).detail()).toBeVisible();
  });
}

staticTest.describe('turning the phone with a tour open', () => {
  staticTest.beforeEach(async ({ on, page }) => {
    await page.goto('/');
    await on(page).list.row('South Loop').do.click();
    await expectRoutesOnMap(page, on, 1);
  });

  staticTest('keeps the route of the tour in view, both ways', async ({ on, page }) => {
    const map = on(page).map();
    const zoomInPortrait = await on(page).map.do.settle();
    await page.setViewportSize(LANDSCAPE);
    await page.reload();
    await expectRoutesOnMap(page, on, 1);
    const zoomInLandscape = await on(page).map.do.settle();

    await page.setViewportSize(PORTRAIT);
    await expect(map).toHaveAttribute('data-zoom', zoomInPortrait);
    await expectRoutesOnMap(page, on, 1);
    await page.setViewportSize(LANDSCAPE);
    await expect(map).toHaveAttribute('data-zoom', zoomInLandscape);
    await expectRoutesOnMap(page, on, 1);
  });

  staticTest('and closing it in landscape shows every route', async ({ on, page }) => {
    await page.setViewportSize(LANDSCAPE);
    await on(page).detail.do.close();
    await expect(on(page).detail()).toBeHidden();
    await expectRoutesOnMap(page, on, 2);

    await on(page).list.row('North Loop').do.click();
    await expectRoutesOnMap(page, on, 1);
  });

  staticTest('leaves the map to the planner until that is closed', async ({ on, page }) => {
    await page.setViewportSize(TABLET_LANDSCAPE);
    await on(page).planner.do.open();
    await expectRoutesOnMap(page, on, 0);

    await page.setViewportSize(PORTRAIT);
    await expectRoutesOnMap(page, on, 0);
    await on(page).planner.do.close();

    await expect(on(page).detail.locators.name).toHaveText('South Loop');
    await expectRoutesOnMap(page, on, 1);
  });

  staticTest('keeps the enlarged map, which then shrinks into place', async ({ on, page }) => {
    const { mapExpand } = on(page).main.locators.buttons;
    await mapExpand.click();
    await page.setViewportSize(LANDSCAPE);
    await expectRoutesOnMap(page, on, 1);
    await mapExpand.click();
    await expect(on(page).detail()).toBeVisible();
    await expectRoutesOnMap(page, on, 1);

    await mapExpand.click();
    await page.setViewportSize(PORTRAIT);
    await expectRoutesOnMap(page, on, 1);
    await mapExpand.click();

    await expect(on(page).detail()).toBeVisible();
    await expectRoutesOnMap(page, on, 1);
    await expect(on(page).places()).toBeHidden();
  });

  staticTest('Back closes a map enlarged before the phone was upright', async ({ on, page }) => {
    const { mapExpand } = on(page).main.locators.buttons;
    await page.setViewportSize(LANDSCAPE);
    await mapExpand.click();
    await expect(mapExpand).toHaveAccessibleName('Restore panels');
    await page.setViewportSize(PORTRAIT);
    await expect(mapExpand).toHaveAccessibleName('Close map');

    await page.goBack();

    await expect(on(page).detail.locators.name).toHaveText('South Loop');
    await expect(on(page).detail()).toBeVisible();
    await expect(mapExpand).toHaveAccessibleName('Expand map');
    await page.goBack();
    await expect(on(page).detail()).toBeHidden();
  });

  staticTest('Back closes a dialog before the map behind it', async ({ on, page }) => {
    const { mapExpand } = on(page).main.locators.buttons;
    await page.setViewportSize(LANDSCAPE);
    await mapExpand.click();
    await on(page).main.do.openHelp();
    await page.setViewportSize(PORTRAIT);
    await expect(mapExpand).toHaveAccessibleName('Close map');

    await page.goBack();
    await expect(on(page).modal.help()).toBeHidden();
    await expect(mapExpand).toHaveAccessibleName('Close map');

    await page.goBack();
    await expect(mapExpand).toHaveAccessibleName('Expand map');
    await expect(on(page).detail()).toBeVisible();
  });

  staticTest(
    'one Back closes the map, however often the phone was turned',
    async ({ on, page }) => {
      const { mapExpand } = on(page).main.locators.buttons;
      await mapExpand.click();
      await page.setViewportSize(LANDSCAPE);
      await expect(mapExpand).toHaveAccessibleName('Restore panels');
      await page.setViewportSize(PORTRAIT);
      await expect(mapExpand).toHaveAccessibleName('Close map');

      await page.goBack();
      await expect(on(page).detail()).toBeVisible();
      await page.goBack();
      await expect(on(page).detail()).toBeHidden();
    },
  );
});

staticTest('a planner scrolled down keeps its controls in reach', async ({ on, page }) => {
  const { buttons } = on(page).planner.locators;
  await planRoute(page, on);
  await on(page).planner.do.scrollWithWheel(400);
  await expect.poll(() => on(page).main.do.scrolledBy()).toBeGreaterThan(56);

  await page.setViewportSize(LANDSCAPE);

  await expect.poll(() => on(page).main.do.scrolledBy()).toBe(0);
  expect(await takesEveryTap(buttons.close)).toBe(true);
  expect(await takesEveryTap(buttons.menu)).toBe(true);
});
