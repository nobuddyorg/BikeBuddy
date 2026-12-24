import { expect, mockTour, staticTest } from '../fixtures/api-mocks';
import { boxOf, takesEveryTap } from '../geometry';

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
