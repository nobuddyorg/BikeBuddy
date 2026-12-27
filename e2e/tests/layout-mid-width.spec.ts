import { expect, mockPhoto, mockTour, staticTest } from '../fixtures/api-mocks';
import { boxOf, type Box } from '../geometry';

// Tablets, phones in landscape and narrow windows: a usable map, and no control over another (#770).

const MIN_MAP_WIDTH_PX = 320;
// A city-sized route fits far above the zoom a world-wide (degenerate) fit falls back to.
const ROUTE_ZOOM_AT_LEAST = 9;

staticTest.use({
  mockAccount: {
    tours: [
      mockTour({
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Alpine Loop',
        heatmapData: [
          [48.1, 11.5],
          [48.15, 11.55],
          [48.2, 11.6],
        ],
        // A located photo puts the pin toggle in the toolbar too: its widest state.
        images: [mockPhoto({ id: '33333333-3333-4333-8333-333333333333', lat: 48.1, lon: 11.5 })],
      }),
      mockTour({ id: '22222222-2222-4222-8222-222222222222', name: 'Coastal Run' }),
    ],
  },
});

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const VIEWPORTS = [
  { width: 769, height: 1024 },
  { width: 820, height: 1180 },
  { width: 844, height: 390 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
];

for (const locale of ['en-US', 'de-DE']) {
  for (const viewport of VIEWPORTS) {
    staticTest.describe(`${viewport.width}×${viewport.height}, ${locale}`, () => {
      staticTest.use({ viewport, locale });

      staticTest(
        'the toolbar stays inside the map and clear of the zoom control',
        async ({ on, page }) => {
          await page.goto('/');
          await expect(on(page).map.locators.pins.toggle).toBeVisible();

          const toolbar = await boxOf(on(page).map.locators.toolbar);
          const pane = await boxOf(on(page).map.locators.pane);
          expect(overlaps(toolbar, await boxOf(on(page).map.locators.zoomControl))).toBe(false);
          expect(toolbar.x).toBeGreaterThanOrEqual(pane.x);
        },
      );

      staticTest('an open tour leaves a usable map showing its route', async ({ on, page }) => {
        await page.goto('/');
        await on(page).list.row('Alpine Loop').do.click();
        await expect(on(page).detail.locators.name).toHaveText('Alpine Loop');

        const pane = await boxOf(on(page).map.locators.pane);
        expect(pane.width).toBeGreaterThanOrEqual(MIN_MAP_WIDTH_PX);
        const toolbar = await boxOf(on(page).map.locators.toolbar);
        expect(overlaps(toolbar, await boxOf(on(page).map.locators.zoomControl))).toBe(false);
        expect(toolbar.x).toBeGreaterThanOrEqual(pane.x);
        await expect(on(page).map()).toHaveAttribute('data-route-lines', '1');
        await expect(on(page).map()).not.toHaveAttribute('data-zooming');
        await expect
          .poll(async () => Number(await on(page).map().getAttribute('data-zoom')))
          .toBeGreaterThanOrEqual(ROUTE_ZOOM_AT_LEAST);

        // In the list's place its way back stands at the left, on the map at the right.
        const close = await boxOf(on(page).detail.locators.buttons.close);
        const name = await boxOf(on(page).detail.locators.name);
        expect(close.x < name.x).toBe(viewport.width < 1100);

        // Closing the tour brings the list back.
        await on(page).detail.do.close();
        await expect(on(page).list.row('Alpine Loop').locators.content).toBeVisible();
      });
    });
  }
}
