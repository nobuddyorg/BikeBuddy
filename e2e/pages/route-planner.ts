import { expect, Locator, Page } from '@playwright/test';
import { boxOf } from '../geometry';
import { initConfirmModal } from './confirm-modal';
import { initPanelMenu } from './panel-menu';
import { initPlaces } from './places';
import { touchGesture } from './touch-gesture';
import { initUploadModal } from './upload-modal';

/** A place on the map, as fractions of its width and height: 0/0 is the top left corner. */
interface MapSpot {
  x: number;
  y: number;
}

/** From one place in the list to another, counted from 0. */
interface StopMove {
  from: number;
  to: number;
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
    /** Two quick taps on one spot, which zoom in there. */
    doubleTapMap(spot: MapSpot): Promise<void>;
    /** Presses the mouse at one spot of the map and drags it to another, without letting go. */
    holdMapOver(drag: { from: MapSpot; to: MapSpot }): Promise<void>;
    /** The same, and lets go there. */
    dragMap(drag: { from: MapSpot; to: MapSpot }): Promise<void>;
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
    /** The next place found or tapped then replaces it. */
    selectStop(index: number): Promise<void>;
    endSelection(): Promise<void>;
    reverse(): Promise<void>;
    /** Without dragging: selects the stop, presses the arrow and lets go of it. */
    moveStopUp(index: number): Promise<void>;
    /** Takes the stop by its grip, with the mouse, and leaves it held over another's place. */
    holdStopOver(move: StopMove): Promise<void>;
    releaseStop(): Promise<void>;
    /** Both of these in one. */
    dragStop(move: StopMove): Promise<void>;
    /** The same with a finger, which needs `hasTouch`. */
    touchDragStop(move: StopMove): Promise<void>;
    removeStop(index: number): Promise<void>;
    /** Clicks a stop's pin on the map, which selects it as its row does. */
    clickPin(index: number): Promise<void>;
    /** Rests the mouse on a stop in the list. */
    pointAtStop(index: number): Promise<void>;
    /** The same on its pin on the map. */
    pointAtPin(index: number): Promise<void>;
    /** Drags a stop's pin across the map by this many pixels, without letting go. */
    holdPin(drag: { index: number; dx: number; dy: number }): Promise<void>;
    /** The same, and lets go there. */
    dragPin(drag: { index: number; dx: number; dy: number }): Promise<void>;
    /** Turns the mouse wheel over the panel, which scrolls a phone's page. */
    scrollWithWheel(deltaY: number): Promise<void>;
    /** Unfolds the settings of the route. */
    openOptions(): Promise<void>;
    limitMotorway(kilometres: number): Promise<void>;
    allowAnyRoad(): Promise<void>;
    avoid(kind: 'tolls' | 'ferries'): Promise<void>;
    makeRoundTrip(): Promise<void>;
    /** What can be done with the plan, in its head. */
    openMenu(): Promise<void>;
    retry(): Promise<void>;
    downloadGpx(): Promise<void>;
    setName(name: string): Promise<void>;
    save(): Promise<void>;
    saveAsNew(): Promise<void>;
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
    /** Leads to OpenStreetMap, whose data the routes are made of. */
    reportMapError: Locator;
    /** What each stop is called, or its coordinates. */
    stopPlaces: Locator;
    /** The buttons of all rows that move a stop up or remove it. */
    /** The stop itself, a button that selects it. */
    stopMains: Locator;
    /** What a stop is dragged by. */
    stopGrips: Locator;
    /** The bar for the selected stop. */
    selection: { root: Locator; text: Locator; up: Locator; down: Locator; done: Locator };
    stopButtons: Locator;
    /** One pin per stop on the map. */
    pins: Locator;
    /** On the map, where the route is a ferry or costs a toll. */
    roadSigns: Locator;
    /** Where the mouse is on the line, which it can take there. */
    lineDot: Locator;
    /** Shown once the route has as many stops as it can. */
    fullNotice: Locator;
    /** One row that says what is chosen, and opens. */
    options: Locator;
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
    /** The line at the lower edge: the search for a route, its figures, or its failure. */
    outcome: Locator;
    result: {
      root: Locator;
      distance: Locator;
      duration: Locator;
      motorway: Locator;
      /** Says that no route with less motorway was found. */
      overLimit: Locator;
      /** Say that no route does without what the rider avoids. */
      tollNeeded: Locator;
      ferryNeeded: Locator;
    };
    save: {
      /** The plan's name, offered once there is something to save. */
      form: Locator;
      name: Locator;
      /** Says that the plan was saved. */
      status: Locator;
      error: Locator;
    };
    /** What the menu holds just now, whether it is open or not: for toBeAttached. */
    offered: {
      newPlan: Locator;
      downloadGpx: Locator;
      /** Only for a plan that is stored. */
      delete: Locator;
    };
    /** Every button on screen in the panel. */
    visibleButtons: Locator;
    /** What the menu of the + calls it: "Plan a route", or "Continue planning". */
    offer: Locator;
    buttons: {
      close: Locator;
      menu: Locator;
      addMapCentre: Locator;
      reverse: Locator;
      newPlan: Locator;
      /** Offered beside an error. */
      retry: Locator;
      downloadGpx: Locator;
      save: Locator;
      /** Offered for a plan that is stored already. */
      saveAsNew: Locator;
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
  const list = page.locator('#planner-stops');
  const stops = list.getByTestId('planner-stop');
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
    stopMains: stops.getByTestId('planner-stop-main'),
    stopGrips: stops.getByTestId('planner-stop-grip'),
    selection: {
      root: page.locator('#planner-selected'),
      text: page.locator('#planner-selected-text'),
      up: page.locator('#btn-planner-stop-up'),
      down: page.locator('#btn-planner-stop-down'),
      done: page.locator('#btn-planner-selected-done'),
    },
    stopButtons: stops.getByRole('button'),
    pins: map.getByTestId('planner-pin'),
    roadSigns: map.getByTestId('road-sign'),
    lineDot: map.getByTestId('planner-line-dot'),
    fullNotice: page.locator('#planner-full'),
    options: page.locator('#planner-options'),
    motorwayLimit: page.locator('#planner-motorway'),
    motorwayHint: page.locator('#planner-motorway-hint'),
    motorwayLimitLabel: page.locator('#planner-motorway-value'),
    curvy,
    roundTrip,
    curvyHint: page.locator('#planner-curvy-hint'),
    checkboxLabels: root.locator('label').filter({ has: roundTrip.or(curvy) }),
    busy: page.locator('#planner-busy'),
    error: page.locator('#planner-error'),
    reportMapError: page.locator('#planner-report-map-error'),
    outcome: page.locator('#planner-outcome'),
    result: {
      root: page.locator('#planner-result'),
      distance: page.locator('#planner-distance'),
      duration: page.locator('#planner-duration'),
      motorway: page.locator('#planner-motorway-used'),
      overLimit: page.locator('#planner-over-limit'),
      tollNeeded: page.locator('#planner-toll-needed'),
      ferryNeeded: page.locator('#planner-ferry-needed'),
    },
    save: {
      form: page.locator('#planner-save'),
      name: page.locator('#planner-name'),
      status: page.locator('#planner-save-status'),
      error: page.locator('#planner-save-error'),
    },
    offered: {
      newPlan: page.locator('#btn-planner-new:not(.hidden)'),
      downloadGpx: page.locator('#btn-planner-download:not(.hidden)'),
      delete: page.locator('#btn-planner-delete:not(.hidden)'),
    },
    visibleButtons: root.getByRole('button').filter({ visible: true }),
    offer: page.locator('#btn-plan-route').getByTestId('new-menu-name'),
    buttons: {
      close: page.locator('#btn-close-planner'),
      menu: page.locator('#btn-planner-menu'),
      addMapCentre: page.locator('#btn-planner-add-centre'),
      reverse: page.locator('#btn-planner-reverse'),
      newPlan: page.locator('#btn-planner-new'),
      retry: page.locator('#btn-planner-retry'),
      downloadGpx: page.locator('#btn-planner-download'),
      save: page.locator('#btn-planner-save'),
      saveAsNew: page.locator('#btn-planner-save-as-new'),
      uploadRide: page.locator('#btn-planner-upload-ride'),
      markAsRidden: page.locator('#btn-planner-mark-done'),
      deletePlan: page.locator('#btn-planner-delete'),
    },
  };

  const menu = initPanelMenu(locators.buttons.menu);

  const openOptions = async () => {
    if ((await locators.options.getAttribute('open')) === null) {
      await locators.options.locator('summary').click();
    }
  };

  const positionOf = async ({ x, y }: MapSpot) => {
    const { width, height } = await boxOf(map);
    return { x: width * x, y: height * y };
  };

  const holdMapOver = async ({ from, to }: { from: MapSpot; to: MapSpot }) => {
    const { x, y } = await boxOf(map);
    const [start, end] = [await positionOf(from), await positionOf(to)];
    await page.mouse.move(x + start.x, y + start.y);
    await page.mouse.down();
    await page.mouse.move(x + end.x, y + end.y, { steps: DRAG_STEPS });
  };

  const holdPin = async ({ index, dx, dy }: { index: number; dx: number; dy: number }) => {
    const pin = locators.pins.nth(index);
    await pin.hover();
    const { x, y, width, height } = await boxOf(pin);
    await page.mouse.down();
    await page.mouse.move(x + width / 2 + dx, y + height / 2 + dy, { steps: DRAG_STEPS });
  };

  const gripOf = (index: number) => locators.stopGrips.nth(index);

  const middleOf = async (locator: Locator) => {
    const { x, y, width, height } = await boxOf(locator);
    return { x: x + width / 2, y: y + height / 2 };
  };

  const dragPath = async ({ from, to }: StopMove) => {
    await gripOf(from).scrollIntoViewIfNeeded();
    return { start: await middleOf(gripOf(from)), end: await middleOf(stops.nth(to)) };
  };

  const holdStopOver = async (move: StopMove) => {
    const { start, end } = await dragPath(move);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x, end.y, { steps: DRAG_STEPS });
  };

  const interactions = {
    open: async () => {
      await initPlaces(page).do.start('planRoute');
      await expect(root).toBeVisible();
    },
    close: async () => locators.buttons.close.click(),
    tapMap: async (spot: MapSpot) => map.click({ position: await positionOf(spot) }),
    touchMap: async (spot: MapSpot) => map.tap({ position: await positionOf(spot) }),
    doubleTapMap: async (spot: MapSpot) => map.dblclick({ position: await positionOf(spot) }),
    holdMapOver,
    dragMap: async (drag: { from: MapSpot; to: MapSpot }) => {
      await holdMapOver(drag);
      await page.mouse.up();
      await expect(map).not.toHaveAttribute('data-click-guard');
    },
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
    startNewPlan: async () => menu.choose(locators.buttons.newPlan),
    selectStop: async (index: number) => locators.stopMains.nth(index).click(),
    endSelection: async () => locators.selection.done.click(),
    moveStopUp: async (index: number) => {
      await locators.stopMains.nth(index).click();
      await locators.selection.up.click();
      await locators.selection.done.click();
    },
    reverse: async () => locators.buttons.reverse.click(),
    holdStopOver,
    releaseStop: async () => page.mouse.up(),
    dragStop: async (move: StopMove) => {
      await holdStopOver(move);
      await page.mouse.up();
      // Until then the next click is taken for the release's own.
      await expect(list).not.toHaveAttribute('data-click-guard');
    },
    touchDragStop: async (move: StopMove) => {
      const { start, end } = await dragPath(move);
      await touchGesture(page, async (send) => {
        await send({ type: 'touchStart', at: start });
        for (let step = 1; step <= DRAG_STEPS; step++) {
          const y = start.y + ((end.y - start.y) * step) / DRAG_STEPS;
          await send({ type: 'touchMove', at: { x: start.x, y } });
        }
        await send({ type: 'touchEnd' });
      });
    },
    removeStop: async (index: number) =>
      stops.nth(index).getByTestId('planner-stop-remove').click(),
    clickPin: async (index: number) => locators.pins.nth(index).click(),
    pointAtStop: async (index: number) => locators.stopMains.nth(index).hover(),
    pointAtPin: async (index: number) => locators.pins.nth(index).hover(),
    holdPin,
    dragPin: async (drag: { index: number; dx: number; dy: number }) => {
      await holdPin(drag);
      await page.mouse.up();
    },
    scrollWithWheel: async (deltaY: number) => {
      await locators.stops.last().hover();
      await page.mouse.wheel(0, deltaY);
    },
    openOptions,
    limitMotorway: async (kilometres: number) => {
      await openOptions();
      await locators.motorwayLimit.fill(String(kilometres));
    },
    allowAnyRoad: async () => {
      await openOptions();
      await locators.curvy.uncheck();
    },
    avoid: async (kind: 'tolls' | 'ferries') => {
      await openOptions();
      await page.locator(`#planner-avoid-${kind}`).check();
    },
    makeRoundTrip: async () => {
      await openOptions();
      await locators.roundTrip.check();
    },
    openMenu: menu.open,
    retry: async () => locators.buttons.retry.click(),
    downloadGpx: async () => menu.choose(locators.buttons.downloadGpx),
    setName: async (name: string) => locators.save.name.fill(name),
    save: async () => locators.buttons.save.click(),
    saveAsNew: async () => menu.choose(locators.buttons.saveAsNew),
    uploadRide: async () => {
      await menu.choose(locators.buttons.uploadRide);
      await expect(initUploadModal(page)()).toBeVisible();
    },
    askToMarkAsRidden: async () => menu.choose(locators.buttons.markAsRidden),
    markAsRidden: async () => {
      await menu.choose(locators.buttons.markAsRidden);
      await initConfirmModal(page).do.confirm();
    },
    deletePlan: async () => menu.choose(locators.buttons.deletePlan),
  };
  return Object.assign(() => root, { locators, do: interactions });
}
