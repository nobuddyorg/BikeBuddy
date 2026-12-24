import { expect, Locator, Page } from '@playwright/test';
import { boxOf } from '../geometry';

/** A place on the map, as fractions of its width and height: 0/0 is the top left corner. */
interface MapSpot {
  x: number;
  y: number;
}

interface RoutePlanner {
  /** Points to self (the planner's panel, which replaces the tour list). */
  (): Locator;
  /** High-level interactions. */
  do: {
    open(): Promise<void>;
    close(): Promise<void>;
    /** Taps the map, which adds a stop there. */
    tapMap(spot: MapSpot): Promise<void>;
    addMapCentre(): Promise<void>;
    clearStops(): Promise<void>;
    moveStopUp(index: number): Promise<void>;
    removeStop(index: number): Promise<void>;
    /** Drags a stop's pin across the map by this many pixels. */
    dragPin(drag: { index: number; dx: number; dy: number }): Promise<void>;
    /** Turns the mouse wheel over the panel, which scrolls a phone's page. */
    scrollWithWheel(deltaY: number): Promise<void>;
    limitMotorway(kilometres: number): Promise<void>;
    allowAnyRoad(): Promise<void>;
    makeRoundTrip(): Promise<void>;
    retry(): Promise<void>;
    downloadGpx(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    title: Locator;
    /** One row per stop, in riding order. */
    stops: Locator;
    /** The buttons of all rows that move a stop up or remove it. */
    stopButtons: Locator;
    /** One pin per stop on the map. */
    pins: Locator;
    /** Shown once the route has as many stops as it can. */
    fullNotice: Locator;
    motorwayLimit: Locator;
    /** The limit the slider stands at, as text. */
    motorwayLimitLabel: Locator;
    curvy: Locator;
    roundTrip: Locator;
    /** Why curvy roads cannot be chosen with stops in between. */
    curvyHint: Locator;
    busy: Locator;
    error: Locator;
    result: {
      root: Locator;
      distance: Locator;
      duration: Locator;
      motorway: Locator;
      /** Says that no route with less motorway was found. */
      overLimit: Locator;
    };
    buttons: {
      open: Locator;
      close: Locator;
      addMapCentre: Locator;
      clearStops: Locator;
      /** Offered beside an error. */
      retry: Locator;
      downloadGpx: Locator;
    };
  };
}

const DRAG_STEPS = 5;

export function initRoutePlanner(page: Page): RoutePlanner {
  const root = page.locator('#planner-panel');
  const map = page.locator('#map');
  const stops = page.locator('#planner-stops').getByTestId('planner-stop');
  const locators = {
    title: page.locator('#planner-title'),
    stops,
    stopButtons: stops.getByRole('button'),
    pins: map.getByTestId('planner-pin'),
    fullNotice: page.locator('#planner-full'),
    motorwayLimit: page.locator('#planner-motorway'),
    motorwayLimitLabel: page.locator('#planner-motorway-value'),
    curvy: page.locator('#planner-curvy'),
    roundTrip: page.locator('#planner-round-trip'),
    curvyHint: page.locator('#planner-curvy-hint'),
    busy: page.locator('#planner-busy'),
    error: page.locator('#planner-error'),
    result: {
      root: page.locator('#planner-result'),
      distance: page.locator('#planner-distance'),
      duration: page.locator('#planner-duration'),
      motorway: page.locator('#planner-motorway-used'),
      overLimit: page.locator('#planner-over-limit'),
    },
    buttons: {
      open: page.locator('#btn-plan-route'),
      close: page.locator('#btn-close-planner'),
      addMapCentre: page.locator('#btn-planner-add-centre'),
      clearStops: page.locator('#btn-planner-clear'),
      retry: page.locator('#btn-planner-retry'),
      downloadGpx: page.locator('#btn-planner-download'),
    },
  };

  const interactions = {
    open: async () => {
      await locators.buttons.open.click();
      await expect(root).toBeVisible();
    },
    close: async () => locators.buttons.close.click(),
    tapMap: async ({ x, y }: MapSpot) => {
      const { width, height } = await boxOf(map);
      await map.click({ position: { x: width * x, y: height * y } });
    },
    addMapCentre: async () => locators.buttons.addMapCentre.click(),
    clearStops: async () => locators.buttons.clearStops.click(),
    moveStopUp: async (index: number) => stops.nth(index).getByTestId('planner-stop-up').click(),
    removeStop: async (index: number) =>
      stops.nth(index).getByTestId('planner-stop-remove').click(),
    dragPin: async ({ index, dx, dy }: { index: number; dx: number; dy: number }) => {
      const pin = locators.pins.nth(index);
      await pin.hover();
      const { x, y, width, height } = await boxOf(pin);
      await page.mouse.down();
      await page.mouse.move(x + width / 2 + dx, y + height / 2 + dy, { steps: DRAG_STEPS });
      await page.mouse.up();
    },
    scrollWithWheel: async (deltaY: number) => {
      await locators.stops.last().hover();
      await page.mouse.wheel(0, deltaY);
    },
    limitMotorway: async (kilometres: number) => locators.motorwayLimit.fill(String(kilometres)),
    allowAnyRoad: async () => locators.curvy.uncheck(),
    makeRoundTrip: async () => locators.roundTrip.check(),
    retry: async () => locators.buttons.retry.click(),
    downloadGpx: async () => locators.buttons.downloadGpx.click(),
  };
  return Object.assign(() => root, { locators, do: interactions });
}
