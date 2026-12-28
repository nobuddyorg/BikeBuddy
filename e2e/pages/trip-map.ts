import { expect, Locator, Page } from '@playwright/test';
import { boxOf } from '../geometry';
import { initMapView } from './map-view';

type Offset = { right?: number; below?: number };

interface TripMap {
  /** Points to self (the Leaflet map with the days of the open trip). */
  (): Locator;
  /** The number on the line of a day; it stands on the line. */
  number(dayNumber: number): Locator;
  /** The marker of the place with this name. */
  pinNamed(name: string | RegExp): Locator;
  /** High-level interactions. */
  do: {
    /** Clicks the line of a day, where its number is, or as many pixels beside that. */
    clickDay(dayNumber: number, beside?: Offset): Promise<void>;
    /** The same with a finger, which needs `hasTouch`. */
    touchDay(dayNumber: number, beside?: Offset): Promise<void>;
    /** Taps with a finger on the straight line from one marker to another, at this share of it. */
    touchBetween(pins: { from: Locator; to: Locator; share: number }): Promise<void>;
    /** Answers for which day something is meant. */
    chooseDay(name: string): Promise<void>;
    /** Takes a marker by as many pixels to another place. */
    drag(pin: Locator, by: Offset): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    hotels: Locator;
    /** How many nights at a hotel, from two. */
    nights: Locator;
    stops: Locator;
    /** Stops that only lead the road. */
    throughs: Locator;
    /** The start, and ends without a hotel. */
    ends: Locator;
    ideas: Locator;
    closures: Locator;
    /** The signs on the parts of the way that are a ferry, or cost a toll. */
    ferries: Locator;
    tolls: Locator;
    /** What a dialog beside the map lists. */
    found: Locator;
    /** The dialog of a hotel, which its marker opens. */
    stay: Locator;
    /** Why routes are missing. */
    routeStatus: Locator;
    menu: Locator;
    entries: {
      stop: Locator;
      sleep: Locator;
      split: Locator;
      otherRoad: Locator;
      closed: Locator;
      nearby: Locator;
    };
    roads: {
      chooser: Locator;
      status: Locator;
      choices: Locator;
      close: Locator;
    };
  };
}

export function initTripMap(page: Page): TripMap {
  const root = page.locator('#map');
  const locators = {
    hotels: root.getByTestId('trip-pin-hotel'),
    nights: root.getByTestId('trip-pin-nights'),
    stops: root.getByTestId('trip-pin-stop'),
    throughs: root.getByTestId('trip-pin-through'),
    ends: root.getByTestId('trip-pin-end'),
    ideas: root.getByTestId('trip-pin-idea'),
    closures: root.getByTestId('trip-pin-closure'),
    ferries: root.getByTestId('trip-pin-ferry'),
    tolls: root.getByTestId('trip-pin-toll'),
    found: root.getByTestId('trip-pin-found'),
    stay: page.locator('#stay-modal'),
    routeStatus: page.locator('#trip-route-status'),
    menu: page.locator('#trip-line-menu'),
    entries: {
      stop: page.locator('#btn-line-stop'),
      sleep: page.locator('#btn-line-sleep'),
      split: page.locator('#btn-line-split'),
      otherRoad: page.locator('#btn-line-other-road'),
      closed: page.locator('#btn-line-closed'),
      nearby: page.locator('#btn-line-nearby'),
    },
    roads: {
      chooser: page.locator('#road-chooser'),
      status: page.locator('#road-chooser-status'),
      choices: page.locator('#road-chooser').getByTestId('road-choice'),
      close: page.locator('#btn-close-roads'),
    },
  };
  const number = (dayNumber: number) =>
    root.getByTestId('line-disc').getByText(String(dayNumber), { exact: true });

  const spotAt = async (target: Locator, { right = 0, below = 0 }: Offset) => {
    await initMapView(page).do.settle();
    await expect(target).toBeVisible();
    const { x, y, width, height } = await boxOf(target);
    return { x: x + width / 2 + right, y: y + height / 2 + below };
  };
  const interactions = {
    clickDay: async (dayNumber: number, beside: Offset = {}) => {
      const { x, y } = await spotAt(number(dayNumber), beside);
      await page.mouse.click(x, y);
    },
    touchDay: async (dayNumber: number, beside: Offset = {}) => {
      const { x, y } = await spotAt(number(dayNumber), beside);
      await page.touchscreen.tap(x, y);
    },
    touchBetween: async ({ from, to, share }: { from: Locator; to: Locator; share: number }) => {
      const [start, end] = [await spotAt(from, {}), await spotAt(to, {})];
      await page.touchscreen.tap(
        start.x + share * (end.x - start.x),
        start.y + share * (end.y - start.y),
      );
    },
    chooseDay: (name: string) =>
      page
        .locator('#trip-choice-modal')
        .getByTestId('trip-choice')
        .filter({ has: page.getByText(name, { exact: true }) })
        .click(),
    drag: async (pin: Locator, by: Offset) => {
      const from = await spotAt(pin, {});
      const to = await spotAt(pin, by);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 6 });
      await page.mouse.up();
    },
  };
  // What Leaflet puts the name on has no size of its own.
  const pinNamed = (name: string | RegExp) =>
    root.getByTitle(name).getByTestId(/^trip-pin-(hotel|stop|through|end|idea|closure)$/);
  return Object.assign(() => root, { number, pinNamed, locators, do: interactions });
}
