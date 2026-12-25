import { expect, Locator, Page } from '@playwright/test';

interface MapView {
  /** Points to self (the Leaflet map; carries data-tiles, data-zoom and data-route-lines). */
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
  };
  /** Raw locators. */
  locators: {
    /** The map pane: the Leaflet map plus its toolbar and overlays. */
    pane: Locator;
    /** In view, photo pins, line style and expand, top right. */
    toolbar: Locator;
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
    buttons: {
      retry: Locator;
    };
    lineStyle: {
      button: Locator;
      /** The popover the button opens. */
      menu: Locator;
      width: Locator;
      opacity: Locator;
      reset: Locator;
    };
    pins: {
      toggle: Locator;
      toggleInput: Locator;
      markers: Locator;
    };
  };
}

export function initMapView(page: Page): MapView {
  const root = page.locator('#map');
  const locators = {
    pane: page.locator('#map-container'),
    toolbar: page.locator('#map-toolbar'),
    zoomControl: root.locator('.leaflet-control-zoom'),
    zoomIn: root.locator('.leaflet-control-zoom-in'),
    zoomOut: root.locator('.leaflet-control-zoom-out'),
    empty: page.locator('#map-empty'),
    loading: page.locator('#map-loading'),
    loadError: page.locator('#map-load-error'),
    loadErrorCard: page.locator('#map-load-error > *'),
    buttons: {
      retry: page.locator('#btn-retry-map'),
    },
    lineStyle: {
      button: page.locator('#btn-line-style'),
      menu: page.locator('#line-style-menu'),
      width: page.locator('#line-style-width'),
      opacity: page.locator('#line-style-opacity'),
      reset: page.locator('#btn-line-style-reset'),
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
  };
  return Object.assign(() => root, { locators, do: interactions });
}
