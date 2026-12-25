import { expect, Locator, Page } from '@playwright/test';
import { boxOf } from '../geometry';
import { initConfirmModal } from './confirm-modal';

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
    /** The same with a finger, which needs `hasTouch`. */
    touchMap(spot: MapSpot): Promise<void>;
    addMapCentre(): Promise<void>;
    /** Double-clicks a found place near its right end, above where a stop's buttons come to lie. */
    doubleClickPlace(index: number): Promise<void>;
    /** Looks a place up with the Enter key, the way a phone's keyboard does too. */
    searchPlace(text: string): Promise<void>;
    /** Takes a found place as the next stop. */
    pickPlace(index: number): Promise<void>;
    /** The same with a finger, which needs `hasTouch`. */
    touchPlace(index: number): Promise<void>;
    startNewPlan(): Promise<void>;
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
    setName(name: string): Promise<void>;
    save(): Promise<void>;
    uploadRide(): Promise<void>;
    /** Up to the question that comes first. */
    askToMarkAsRidden(): Promise<void>;
    markAsRidden(): Promise<void>;
    deletePlan(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    title: Locator;
    /** Says how to add stops while there are too few for a route. */
    hint: Locator;
    search: {
      input: Locator;
      submit: Locator;
      /** The number of places found, or why there are none. */
      status: Locator;
      /** One button per place found. */
      places: Locator;
    };
    /** One row per stop, in riding order. */
    stops: Locator;
    /** Tells a screen reader which stop was added. */
    stopStatus: Locator;
    /** What each stop is called, or its coordinates. */
    stopPlaces: Locator;
    /** The buttons of all rows that move a stop up or remove it. */
    stopButtons: Locator;
    /** One pin per stop on the map. */
    pins: Locator;
    /** Shown once the route has as many stops as it can. */
    fullNotice: Locator;
    motorwayLimit: Locator;
    /** Where the motorway is used. */
    motorwayHint: Locator;
    /** The limit the slider stands at, as text. */
    motorwayLimitLabel: Locator;
    curvy: Locator;
    roundTrip: Locator;
    /** Why curvy roads cannot be chosen with stops in between. */
    curvyHint: Locator;
    /** Both checkboxes with their texts, which toggle them too. */
    checkboxLabels: Locator;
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
    save: {
      /** Name, save and download, offered once there is something to save. */
      form: Locator;
      name: Locator;
      /** Says that the plan was saved. */
      status: Locator;
      error: Locator;
      /** What only a saved plan offers. */
      savedActions: Locator;
    };
    /** Every button on screen in the panel. */
    visibleButtons: Locator;
    buttons: {
      open: Locator;
      close: Locator;
      addMapCentre: Locator;
      newPlan: Locator;
      /** Offered beside an error. */
      retry: Locator;
      downloadGpx: Locator;
      save: Locator;
      uploadRide: Locator;
      markAsRidden: Locator;
      deletePlan: Locator;
    };
  };
}

const DRAG_STEPS = 5;

export function initRoutePlanner(page: Page): RoutePlanner {
  const root = page.locator('#planner-panel');
  const map = page.locator('#map');
  const stops = page.locator('#planner-stops').getByTestId('planner-stop');
  const roundTrip = page.locator('#planner-round-trip');
  const curvy = page.locator('#planner-curvy');
  const locators = {
    title: page.locator('#planner-title'),
    hint: page.locator('#planner-hint'),
    search: {
      input: page.locator('#planner-search-input'),
      submit: page.locator('#btn-planner-search'),
      status: page.locator('#planner-search-status'),
      places: page.locator('#planner-places').getByTestId('planner-place'),
    },
    stops,
    stopStatus: page.locator('#planner-stop-status'),
    stopPlaces: stops.getByTestId('planner-stop-place'),
    stopButtons: stops.getByRole('button'),
    pins: map.getByTestId('planner-pin'),
    fullNotice: page.locator('#planner-full'),
    motorwayLimit: page.locator('#planner-motorway'),
    motorwayHint: page.locator('#planner-motorway-hint'),
    motorwayLimitLabel: page.locator('#planner-motorway-value'),
    curvy,
    roundTrip,
    curvyHint: page.locator('#planner-curvy-hint'),
    checkboxLabels: root.locator('label').filter({ has: roundTrip.or(curvy) }),
    busy: page.locator('#planner-busy'),
    error: page.locator('#planner-error'),
    result: {
      root: page.locator('#planner-result'),
      distance: page.locator('#planner-distance'),
      duration: page.locator('#planner-duration'),
      motorway: page.locator('#planner-motorway-used'),
      overLimit: page.locator('#planner-over-limit'),
    },
    save: {
      form: page.locator('#planner-save'),
      name: page.locator('#planner-name'),
      status: page.locator('#planner-save-status'),
      error: page.locator('#planner-save-error'),
      savedActions: page.locator('#planner-saved-actions'),
    },
    visibleButtons: root.getByRole('button').filter({ visible: true }),
    buttons: {
      open: page.locator('#btn-plan-route'),
      close: page.locator('#btn-close-planner'),
      addMapCentre: page.locator('#btn-planner-add-centre'),
      newPlan: page.locator('#btn-planner-new'),
      retry: page.locator('#btn-planner-retry'),
      downloadGpx: page.locator('#btn-planner-download'),
      save: page.locator('#btn-planner-save'),
      uploadRide: page.locator('#btn-planner-upload-ride'),
      markAsRidden: page.locator('#btn-planner-mark-done'),
      deletePlan: page.locator('#btn-planner-delete'),
    },
  };

  const positionOf = async ({ x, y }: MapSpot) => {
    const { width, height } = await boxOf(map);
    return { x: width * x, y: height * y };
  };

  const interactions = {
    open: async () => {
      await locators.buttons.open.click();
      await expect(root).toBeVisible();
    },
    close: async () => locators.buttons.close.click(),
    tapMap: async (spot: MapSpot) => map.click({ position: await positionOf(spot) }),
    touchMap: async (spot: MapSpot) => map.tap({ position: await positionOf(spot) }),
    addMapCentre: async () => locators.buttons.addMapCentre.click(),
    searchPlace: async (text: string) => {
      await locators.search.input.fill(text);
      await locators.search.input.press('Enter');
    },
    pickPlace: async (index: number) => locators.search.places.nth(index).click(),
    touchPlace: async (index: number) => locators.search.places.nth(index).tap(),
    doubleClickPlace: async (index: number) => {
      const place = locators.search.places.nth(index);
      const { width, height } = await boxOf(place);
      await place.dblclick({ position: { x: width - 14, y: height / 2 } });
    },
    startNewPlan: async () => locators.buttons.newPlan.click(),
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
    setName: async (name: string) => locators.save.name.fill(name),
    save: async () => locators.buttons.save.click(),
    uploadRide: async () => locators.buttons.uploadRide.click(),
    askToMarkAsRidden: async () => locators.buttons.markAsRidden.click(),
    markAsRidden: async () => {
      await locators.buttons.markAsRidden.click();
      await initConfirmModal(page).do.confirm();
    },
    deletePlan: async () => locators.buttons.deletePlan.click(),
  };
  return Object.assign(() => root, { locators, do: interactions });
}
