import { Locator, Page } from '@playwright/test';
import { dragRow, touchDragRow } from './row-drag';

/** The entries of a day's menu, as their buttons are called. */
type DayEntry =
  | 'note'
  | 'choose-ride'
  | 'mark'
  | 'earlier'
  | 'later'
  | 'duplicate'
  | 'split'
  | 'join'
  | 'reverse'
  | 'loop'
  | 'suggest-loop'
  | 'nearby'
  | 'plan-b'
  | 'movable'
  | 'optional'
  | 'transfer'
  | 'skip'
  | 'end-here'
  | 'restore'
  | 'gpx'
  | 'to-plans'
  | 'delete';

type StopEntry =
  'earlier' | 'later' | 'visit' | 'filled-up' | 'through' | 'to-day' | 'to-ideas' | 'remove';

interface TripDay {
  /** Points to self (the card of the day). */
  (): Locator;
  /** The row of the stop with this name in the opened card. */
  stop(name: string): Locator;
  /** This entry of the menu of a day. */
  entry(entry: DayEntry): Locator;
  /** High-level interactions. */
  do: {
    /** Selects and opens it, or closes it again. */
    toggle(): Promise<void>;
    openMenu(): Promise<void>;
    /** Opens the menu of the day and takes this entry. */
    choose(entry: DayEntry): Promise<void>;
    /** The same with the menu of a stop. */
    chooseForStop(name: string, entry: StopEntry): Promise<void>;
    /** To the place of another row, by the grip and with the mouse. */
    dragTo(target: Locator): Promise<void>;
    /** The same with a finger, which needs `hasTouch`. */
    touchDragTo(target: Locator): Promise<void>;
    dragStop(move: { name: string; to: string }): Promise<void>;
    openRoads(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    head: Locator;
    menuButton: Locator;
    /** The sign beside the figures of a day that is too much. */
    warningSign: Locator;
    warnings: Locator;
    /** The buttons of the stops, in their order. */
    stops: Locator;
    departAt: Locator;
    addStop: Locator;
    /** The places where the day begins and ends, each with its button. */
    start: Locator;
    end: Locator;
    moveStart: Locator;
    moveEnd: Locator;
    retryRoute: Locator;
    swapPlanB: Locator;
    removePlanB: Locator;
    makeMovable: Locator;
    motorway: Locator;
    motorwayAt: Locator;
    curvy: Locator;
    avoidTolls: Locator;
    avoidFerries: Locator;
    breaks: Locator;
    /** How much longer this rider usually needs, and the button that plans for it. */
    pace: { root: Locator; apply: Locator };
    roadsAsTrip: Locator;
    /** Forgets the closed roads of the day. */
    openAllRoads: Locator;
  };
}

/** The row at this place among the days; days of rest one after the other are one row. */
export function initTripDay(page: Page, number: number): TripDay {
  const root = page
    .locator('#trip-panel')
    .getByTestId('trip-day')
    .nth(number - 1);
  const list = page.locator('#trip-days');
  const stops = root.getByTestId('trip-select-stop');
  const [start, end] = ['start', 'end'].map((name) => root.getByTestId(`trip-day-${name}`));
  const locators = {
    head: root.getByTestId('trip-day-head'),
    menuButton: root.getByTestId('trip-day-menu'),
    warningSign: root.getByTestId('trip-warning-sign'),
    warnings: root.getByTestId('trip-warning'),
    stops,
    departAt: root.getByTestId('trip-field-departMinute'),
    addStop: root.getByTestId('trip-add-stop'),
    start,
    end,
    moveStart: start.getByRole('button'),
    moveEnd: end.getByRole('button'),
    retryRoute: root.getByTestId('trip-retry-route'),
    swapPlanB: root.getByTestId('trip-swap-plan-b'),
    removePlanB: root.getByTestId('trip-remove-plan-b'),
    makeMovable: root.getByTestId('trip-make-movable'),
    motorway: root.getByTestId('trip-field-motorwayKm'),
    motorwayAt: root.getByTestId('trip-field-motorwayAt'),
    curvy: root.getByTestId('trip-field-curvy'),
    avoidTolls: root.getByTestId('trip-field-avoidTolls'),
    avoidFerries: root.getByTestId('trip-field-avoidFerries'),
    breaks: root.getByTestId('trip-field-breakMinutes'),
    pace: {
      root: root.getByTestId('trip-pace'),
      apply: root.getByTestId('trip-pace').getByRole('button'),
    },
    roadsAsTrip: root.getByTestId('trip-roads-as-trip'),
    openAllRoads: root.getByTestId('trip-open-roads'),
  };
  const stop = (name: string) => root.getByTestId('trip-stop').filter({ hasText: name });
  const entry = (name: DayEntry) => page.locator(`#btn-day-${name}`);
  // That of the day, not of one of its stops.
  const grip = locators.head.getByTestId('trip-grip');
  const interactions = {
    toggle: () => locators.head.click(),
    openMenu: () => locators.menuButton.click(),
    choose: async (name: DayEntry) => {
      await locators.menuButton.click();
      await entry(name).click();
    },
    chooseForStop: async (name: string, entry: StopEntry) => {
      await stop(name).getByTestId('trip-stop-menu').click();
      await page.locator(`#btn-stop-${entry}`).click();
    },
    dragTo: (target: Locator) => dragRow(page, { list, grip, target }),
    touchDragTo: (target: Locator) => touchDragRow(page, { grip, target }),
    dragStop: ({ name, to }: { name: string; to: string }) =>
      dragRow(page, {
        list: root.getByTestId('trip-stops'),
        grip: stop(name).getByTestId('trip-grip'),
        target: stop(to),
      }),
    openRoads: () => root.getByTestId('trip-roads').locator('summary').click(),
  };
  return Object.assign(() => root, { stop, entry, locators, do: interactions });
}

interface TripNight {
  /** Points to self (the row between two days). */
  (): Locator;
  /** Raw locators. */
  locators: {
    /** Selects the hotel and shows what belongs to it. */
    hotel: Locator;
    warnings: Locator;
    restCount: Locator;
    fewerRests: Locator;
    moreRests: Locator;
    details: Locator;
    /** Also "Choose" where nobody knows yet where to sleep. */
    move: Locator;
  };
}

/** The row at this place among the nights; all nights at a hotel are one row. */
export function initTripNight(page: Page, number: number): TripNight {
  const root = page
    .locator('#trip-panel')
    .getByTestId('trip-night')
    .nth(number - 1);
  const locators = {
    hotel: root.getByTestId('trip-select-stay'),
    warnings: root.getByTestId('trip-warning'),
    restCount: root.getByTestId('trip-rest-count'),
    fewerRests: root.getByTestId('trip-fewer-rests'),
    moreRests: root.getByTestId('trip-more-rests'),
    details: root.getByTestId('trip-open-stay'),
    move: root.getByTestId('trip-move-night'),
  };
  return Object.assign(() => root, { locators });
}
