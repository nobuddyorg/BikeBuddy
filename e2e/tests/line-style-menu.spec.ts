import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { boxOf, takesEveryTap, tapHeightOf } from '../geometry';

// The menu lies above everything on the map, and its texts fit in every language.

staticTest.use({
  mockAccount: {
    tours: [
      mockTour({
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Alpine Loop',
        heatmapData: [
          [48.1, 11.5],
          [48.2, 11.6],
        ],
      }),
    ],
  },
});

for (const viewport of [
  { width: 390, height: 664 },
  { width: 320, height: 568 },
]) {
  staticTest(
    `on a tour's small map at ${viewport.width} px, a tap on Reset hits Reset`,
    async ({ on, page }) => {
      await page.setViewportSize(viewport);
      await page.goto('/');
      await on(page).list.row('Alpine Loop').do.click();
      const { lineStyle } = on(page).map.locators;
      await lineStyle.button.click();

      expect(await takesEveryTap(lineStyle.reset)).toBe(true);
      expect(await takesEveryTap(lineStyle.menu)).toBe(true);
    },
  );
}

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  staticTest('the sheet leaves the map to see, and Back takes it alone', async ({ on, page }) => {
    await page.goto('/');
    await on(page).list.row('Alpine Loop').do.click();
    const { map } = on(page);
    const { button, close, menu, width } = map.locators.lineStyle;
    await button.click();

    const sheet = await boxOf(menu);
    const drawnOn = await boxOf(map());
    expect(sheet.y).toBeGreaterThanOrEqual(drawnOn.y + drawnOn.height);
    expect(sheet.y + sheet.height).toBeCloseTo(844, 0);
    // No veil lies over the line whose colour is being chosen.
    expect(await tapHeightOf(map())).toBeGreaterThan(drawnOn.height - 20);
    await width.fill('9');
    await on(page).a11y.check('the line style of a tour on a phone');

    await page.goBack();
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();
    await expect(on(page).detail()).toBeVisible();

    await button.click();
    await close.click();
    await expect(menu).toBeHidden();
  });
});

for (const locale of ['de', 'en', 'es', 'fr', 'it', 'nl', 'pt']) {
  staticTest.describe(`in ${locale}`, () => {
    staticTest.use({ locale });

    staticTest('the sliders line up and the button holds its text', async ({ on, page }) => {
      await page.goto('/');
      const { lineStyle } = on(page).map.locators;
      await lineStyle.button.click();

      const width = await boxOf(lineStyle.width);
      const opacity = await boxOf(lineStyle.opacity);
      expect(opacity.x).toBeCloseTo(width.x, 0);
      expect(opacity.width).toBeCloseTo(width.width, 0);
      const spill = await lineStyle.reset.evaluate(
        (button) => button.scrollWidth - button.clientWidth,
      );
      expect(spill).toBe(0);
    });
  });
}
