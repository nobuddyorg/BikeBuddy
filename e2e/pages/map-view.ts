import { expect, Locator, Page } from '@playwright/test';
import { stopClock } from '../clock';
import { boxOf } from '../geometry';
import type { Point } from './touch-gesture';

type LineEnd = 'north' | 'south';
type Offset = { right: number; below: number };

interface MapView {
  /** Points to self (the Leaflet map; carries data-tiles, data-zoom, data-route-lines and data-pale-lines). */
  (): Locator;
  /** High-level interactions. */
  do: {
    showPins(): Promise<void>;
    hidePins(): Promise<void>;
    /** Up to `steps` levels, fewer at Leaflet's minimum zoom. */
    zoomOut(steps: number): Promise<void>;
    /** Up to `steps` levels, fewer at Leaflet's maximum zoom. */
    zoomIn(steps: number): Promise<void>;
    retryLoad(): Promise<void>;
    /** Waits until a camera move that has just begun is over; returns the zoom it ended at. */
    settle(): Promise<string>;
    /** How many pixels the route lines cover: they are drawn on a canvas, with no element each. */
    paintedPixels(): Promise<number>;
    /** From 0 to 255, how opaque the strongest line on that canvas is. */
    lineStrength(): Promise<number>;
    /** Where on the page the middle of the northernmost or southernmost line is drawn. */
    lineSpot(end: LineEnd): Promise<Point>;
    /** Clicks that line. */
    clickLine(end: LineEnd): Promise<void>;
    hoverLine(end: LineEnd): Promise<void>;
    /** Two clicks as quick as a double click. */
    doubleClickLine(end: LineEnd): Promise<void>;
    /** The same as clickLine with a finger, which needs `hasTouch`. */
    touchLine(end: LineEnd): Promise<void>;
    /** Clicks the middle of the map, or as many pixels beside it. */
    clickCentre(beside?: Partial<Offset>): Promise<void>;
    /** The same with a finger, which needs `hasTouch`. */
    touchCentre(beside?: Partial<Offset>): Promise<void>;
    /** Two taps with no time between them, which needs an installed clock. */
    doubleTouchCentre(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    /** The map pane: the Leaflet map plus its toolbar and overlays. */
    pane: Locator;
    /** The tile layer, which the dark theme's filter lands on (ui/map.js). */
    tiles: Locator;
    /** In view, photo pins, line style and expand, top right. */
    toolbar: Locator;
    /** The numbers on the lines of a collection. */
    discs: Locator;
    /** What a number stands in, which says how its line is shown. */
    discMarkers: Locator;
    /** Leaflet's own +/- control, top left. */
    zoomControl: Locator;
    zoomIn: Locator;
    zoomOut: Locator;
    empty: Locator;
    /** Shown until the routes of every tour have arrived. */
    loading: Locator;
    loadError: Locator;
    /** The box of loadError, which itself spans the map. */
    loadErrorCard: Locator;
    /** Says that there is no tour, or that there is no network for them. */
    emptyText: Locator;
    buttons: {
      retry: Locator;
      /** Below a phone's map, for its height. */
      grip: Locator;
    };
    lineStyle: {
      button: Locator;
      /** The sheet the button opens; beside a map it lies at the button. */
      menu: Locator;
      width: Locator;
      opacity: Locator;
      reset: Locator;
      /** On a phone only. */
      close: Locator;
    };
    pins: {
      toggle: Locator;
      toggleInput: Locator;
      markers: Locator;
      photos: Locator;
    };
  };
}

export function initMapView(page: Page): MapView {
  const root = page.locator('#map');
  const locators = {
    pane: page.locator('#map-container'),
    tiles: root.locator('.leaflet-tile-pane .leaflet-layer'),
    toolbar: page.locator('#map-toolbar'),
    discs: root.getByTestId('line-disc'),
    discMarkers: root.locator('.line-disc-marker'),
    zoomControl: root.locator('.leaflet-control-zoom'),
    zoomIn: root.locator('.leaflet-control-zoom-in'),
    zoomOut: root.locator('.leaflet-control-zoom-out'),
    empty: page.locator('#map-empty'),
    emptyText: page.locator('#map-empty-text'),
    loading: page.locator('#map-loading'),
    loadError: page.locator('#map-load-error'),
    loadErrorCard: page.locator('#map-load-error > *'),
    buttons: {
      retry: page.locator('#btn-retry-map'),
      grip: page.locator('#map-grip'),
    },
    lineStyle: {
      button: page.locator('#btn-line-style'),
      menu: page.locator('#line-style-menu'),
      width: page.locator('#line-style-width'),
      opacity: page.locator('#line-style-opacity'),
      reset: page.locator('#btn-line-style-reset'),
      close: page.locator('#btn-close-line-style'),
    },
    pins: {
      toggle: page.locator('#pin-toggle'),
      toggleInput: page.locator('#pin-toggle-input'),
      markers: root.getByTestId('photo-pin'),
      photos: root.getByTestId('photo-pin').locator('img'),
    },
  };
  // Leaflet drops a click mid-animation, so each step starts once no zoom animates (data-zooming
  // gone, e.g. after a tour's fit) and waits for data-zoom (set on zoomend).
  const zoom = async ({ button, steps }: { button: Locator; steps: number }) => {
    for (let step = 0; step < steps; step++) {
      await expect(root).not.toHaveAttribute('data-zooming');
      // At its limit Leaflet disables the button, and click() would wait forever.
      if ((await button.getAttribute('aria-disabled')) === 'true') return;
      const zoomBefore = await root.getAttribute('data-zoom');
      await button.click();
      await expect(root).not.toHaveAttribute('data-zoom', zoomBefore ?? '');
    }
  };

  const centreSpot = async ({ right = 0, below = 0 }: Partial<Offset>) => {
    await interactions.settle();
    const { x, y, width, height } = await boxOf(root);
    return { x: x + width / 2 + right, y: y + height / 2 + below };
  };

  const interactions = {
    showPins: async () => locators.pins.toggleInput.check(),
    hidePins: async () => locators.pins.toggleInput.uncheck(),
    zoomOut: async (steps: number) => zoom({ button: locators.zoomOut, steps }),
    zoomIn: async (steps: number) => zoom({ button: locators.zoomIn, steps }),
    retryLoad: async () => locators.buttons.retry.click(),
    settle: async () => {
      // Leaflet begins a zoom animation, and with it data-zooming, only in the next frame.
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
      await expect(root).not.toHaveAttribute('data-zooming');
      await expect(root.locator('.leaflet-map-pane')).not.toHaveClass(/leaflet-pan-anim/);
      return (await root.getAttribute('data-zoom')) ?? '';
    },
    paintedPixels: async () =>
      root.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
        const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
        return data.filter((channel, index) => index % 4 === 3 && channel > 0).length;
      }),
    lineStrength: async () =>
      root.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
        const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
        return data.reduce(
          (most, channel, index) => (index % 4 === 3 ? Math.max(most, channel) : most),
          0,
        );
      }),
    lineSpot: async (end: LineEnd) => {
      await interactions.settle();
      return root.locator('canvas').evaluate((canvas: HTMLCanvasElement, wanted) => {
        const { width, height } = canvas;
        const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height);
        const paintedIn = (row: number) =>
          Array.from({ length: width }, (_, column) => column).filter(
            (column) => data[(row * width + column) * 4 + 3] > 0,
          );
        const rows = Array.from({ length: height }, (_, row) => row).filter(
          (row) => paintedIn(row).length > 0,
        );
        const row = wanted === 'north' ? rows[0] : rows[rows.length - 1];
        const columns = paintedIn(row);
        const box = canvas.getBoundingClientRect();
        return {
          x: box.x + (columns[Math.floor(columns.length / 2)] * box.width) / width,
          y: box.y + (row * box.height) / height,
        };
      }, end);
    },
    clickLine: async (end: LineEnd) => {
      const { x, y } = await interactions.lineSpot(end);
      await page.mouse.click(x, y);
    },
    hoverLine: async (end: LineEnd) => {
      const { x, y } = await interactions.lineSpot(end);
      await page.mouse.move(x, y);
    },
    doubleClickLine: async (end: LineEnd) => {
      const { x, y } = await interactions.lineSpot(end);
      await page.mouse.dblclick(x, y);
    },
    touchLine: async (end: LineEnd) => {
      const { x, y } = await interactions.lineSpot(end);
      await page.touchscreen.tap(x, y);
    },
    clickCentre: async (beside = {}) => {
      const { x, y } = await centreSpot(beside);
      await page.mouse.click(x, y);
    },
    touchCentre: async (beside = {}) => {
      const { x, y } = await centreSpot(beside);
      await page.touchscreen.tap(x, y);
    },
    doubleTouchCentre: async () => {
      const { x, y } = await centreSpot({});
      await stopClock(page);
      await page.touchscreen.tap(x, y);
      await page.touchscreen.tap(x, y);
      await page.clock.resume();
    },
  };
  return Object.assign(() => root, { locators, do: interactions });
}
