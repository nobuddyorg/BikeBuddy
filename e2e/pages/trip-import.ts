import { Locator, Page } from '@playwright/test';
import { cardOf } from './dialog-card';
import { initPlaces } from './places';

export type TextFile = { name: string; mimeType: string; buffer: Buffer };

/** The locators every dialog that makes a trip has. */
interface MakingLocators {
  /** The visible card inside the dimmed overlay. */
  card: Locator;
  /** What it is doing. */
  status: Locator;
  error: Locator;
  create: Locator;
  close: Locator;
}

interface TripImport {
  /** Points to self ("New trip" in the place of the list). */
  (): Locator;
  /** High-level interactions. */
  do: {
    /** With "New trip" beside "Plan a route". */
    open(): Promise<void>;
    /** Looks for a place, and takes the first one that is found. */
    pickPlace(name: string): Promise<void>;
    pickTripFile(file: TextFile): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    question: Locator;
    /** The start, once it is known, until the end is. */
    chosenStart: Locator;
    /** The ways to a trip from something that is there. */
    sources: Locator;
    /** The pin of the start on the map. */
    pins: Locator;
    status: Locator;
    error: Locator;
    buttons: {
      changeStart: Locator;
      useLocation: Locator;
      fromPlans: Locator;
      fromGpx: Locator;
      fromText: Locator;
      fromFile: Locator;
      close: Locator;
    };
  };
  /** Saved plans, a day each. */
  plans: {
    (): Locator;
    /** The plan with this name, a button that says which day it becomes. */
    plan(name: string): Locator;
    locators: MakingLocators & { plans: Locator; empty: Locator };
  };
  /** GPX files. */
  gpx: {
    (): Locator;
    pickFiles(files: TextFile[]): Promise<void>;
    /** One after so many kilometres or hours. */
    splitAfter(limit: { unit: 'km' | 'hours'; value: number }): Promise<void>;
    locators: MakingLocators & {
      files: Locator;
      remove: Locator;
      movable: Locator;
      exact: Locator;
      split: Locator;
      limit: Locator;
      notices: Locator;
    };
  };
  /** The answer of an AI, or any other text. */
  text: {
    (): Locator;
    read(text: string): Promise<void>;
    /** The place with this name in the list to check, a button that opens what else it can be. */
    place(name: string): Locator;
    locators: MakingLocators & {
      start: Locator;
      destination: Locator;
      days: Locator;
      km: Locator;
      motorway: Locator;
      wishes: Locator;
      question: Locator;
      copy: Locator;
      copied: Locator;
      answer: Locator;
      answerError: Locator;
      checkTitle: Locator;
      checkedDays: Locator;
      /** Everything to tap or type in that is on screen. */
      controls: Locator;
      /** What else the open place can be. */
      choices: Locator;
      search: Locator;
      leaveOut: Locator;
      notices: Locator;
      unread: Locator;
      retry: Locator;
      back: Locator;
    };
  };
}

const makingLocators = (page: Page, name: string) => ({
  card: cardOf(page.locator(`#trip-${name}-modal`)),
  status: page.locator(`#trip-${name}-status`),
  error: page.locator(`#trip-${name}-error`),
  create: page.locator(`#btn-create-trip-from-${name}`),
  close: page.locator(`#btn-close-trip-${name}`),
});

export function initTripImport(page: Page): TripImport {
  const root = page.locator('#new-trip-panel');
  const locators = {
    question: page.locator('#new-trip-question'),
    chosenStart: page.locator('#new-trip-chosen-start'),
    sources: page.locator('#new-trip-sources'),
    pins: page.locator('#map').getByTestId('planner-pin'),
    status: page.locator('#new-trip-status'),
    error: page.locator('#new-trip-error'),
    buttons: {
      changeStart: page.locator('#btn-change-new-trip-start'),
      useLocation: page.locator('#btn-use-location'),
      fromPlans: page.locator('#btn-new-trip-plans'),
      fromGpx: page.locator('#btn-new-trip-gpx'),
      fromText: page.locator('#btn-new-trip-text'),
      fromFile: page.locator('#btn-new-trip-file'),
      close: page.locator('#btn-close-new-trip'),
    },
  };
  const planButtons = page.locator('#trip-plan-list').getByTestId('trip-plan');
  const gpxFiles = page.locator('#trip-gpx-list').getByTestId('trip-file');
  const split = page.locator('#trip-gpx-split');
  const limit = page.locator('#trip-gpx-limit');
  const ways = page.locator('#trip-gpx-way');
  const checkList = page.locator('#trip-check-list');
  const answer = page.locator('#trip-answer');
  return Object.assign(() => root, {
    locators,
    do: {
      open: async () => {
        await initPlaces(page).do.start('trip');
        await root.waitFor();
      },
      pickPlace: async (name: string) => {
        await root.getByTestId('place-input').fill(name);
        await root.getByTestId('place-search').click();
        await root.getByTestId('planner-place').first().click();
      },
      pickTripFile: (file: TextFile) => page.locator('#trip-file-input').setInputFiles(file),
    },
    plans: Object.assign(() => page.locator('#trip-plans-modal'), {
      plan: (name: string) => planButtons.filter({ hasText: name }),
      locators: {
        ...makingLocators(page, 'plans'),
        plans: planButtons,
        empty: page.locator('#trip-plans-empty'),
      },
    }),
    gpx: Object.assign(() => page.locator('#trip-gpx-modal'), {
      pickFiles: (files: TextFile[]) => page.locator('#trip-gpx-files').setInputFiles(files),
      splitAfter: async ({ unit, value }: { unit: 'km' | 'hours'; value: number }) => {
        await split.selectOption(unit);
        await limit.fill(String(value));
        await limit.blur();
      },
      locators: {
        ...makingLocators(page, 'gpx'),
        files: gpxFiles,
        remove: gpxFiles.getByTestId('trip-file-remove'),
        movable: ways.getByRole('radio').first(),
        exact: ways.getByRole('radio').last(),
        split,
        limit,
        notices: page.locator('#trip-gpx-notices'),
      },
    }),
    text: Object.assign(() => page.locator('#trip-text-modal'), {
      read: async (text: string) => {
        await answer.fill(text);
        await page.locator('#btn-read-answer').click();
      },
      place: (name: string) => checkList.getByTestId('trip-check-place').filter({ hasText: name }),
      locators: {
        ...makingLocators(page, 'text'),
        status: page.locator('#trip-check-status'),
        error: page.locator('#trip-check-error'),
        start: page.locator('#trip-question-start'),
        destination: page.locator('#trip-question-destination'),
        days: page.locator('#trip-question-days'),
        km: page.locator('#trip-question-km'),
        motorway: page.locator('#trip-question-motorway'),
        wishes: page.locator('#trip-question-wishes'),
        question: page.locator('#trip-question'),
        copy: page.locator('#btn-copy-question'),
        copied: page.locator('#trip-question-status'),
        answer,
        answerError: page.locator('#trip-answer-error'),
        checkTitle: page.locator('#trip-check-title'),
        checkedDays: checkList.getByTestId('trip-check-day'),
        controls: page
          .locator('#trip-text-modal')
          .locator('button, input, select, textarea, summary')
          .filter({ visible: true }),
        choices: checkList.getByTestId('planner-place').filter({ visible: true }),
        search: checkList.getByTestId('place-input').filter({ visible: true }),
        leaveOut: checkList.getByTestId('trip-check-leave-out').filter({ visible: true }),
        notices: page.locator('#trip-check-notices'),
        unread: page.locator('#trip-check-unread'),
        retry: page.locator('#btn-retry-check'),
        back: page.locator('#btn-back-to-text'),
      },
    }),
  });
}
