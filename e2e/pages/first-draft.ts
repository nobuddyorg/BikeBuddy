import { Locator, Page } from '@playwright/test';

type Question = 'start' | 'end' | 'wishes';

/** "First draft" in the panel of a new trip. */
interface FirstDraft {
  /** Points to self (what stands in the place of the questions). */
  (): Locator;
  /** High-level interactions. */
  do: {
    /** From the questions of a new trip, before its start is chosen. */
    open(): Promise<void>;
    /** Looks for a place, and takes the first one that is found. */
    pick(question: Question, name: string): Promise<void>;
    remove(name: string): Promise<void>;
    divideBy(division: { hours: number } | { days: number }): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    entry: Locator;
    title: Locator;
    roundTrip: Locator;
    start: Locator;
    end: Locator;
    /** The places to pass that were chosen, in their order. */
    wishes: Locator;
    /** What looks for a place, by the question it answers. */
    search: Record<Question, Locator>;
    addPlace: Locator;
    useLocation: Locator;
    hours: Locator;
    show: Locator;
    status: Locator;
    /** Why there is no draft, and the button that leads to what can be changed. */
    problem: Locator;
    solve: Locator;
    /** The draft itself, before there is a trip. */
    result: {
      summary: Locator;
      days: Locator;
      ferry: Locator;
      /** That towns are looked for, or some are missing. */
      towns: Locator;
      error: Locator;
      create: Locator;
      change: Locator;
    };
  };
}

export function initFirstDraft(page: Page): FirstDraft {
  const root = page.locator('#first-draft');
  const box = (question: Question) => page.locator(`#first-draft-${question}-search`);
  const searchIn = (question: Question) => box(question).getByTestId('place-input');
  const locators = {
    entry: page.locator('#btn-new-trip-draft'),
    title: page.locator('#first-draft-title'),
    roundTrip: page.locator('#first-draft-round-trip'),
    start: root.getByTestId('draft-start'),
    end: root.getByTestId('draft-end'),
    wishes: root.getByTestId('draft-wish'),
    search: { start: searchIn('start'), end: searchIn('end'), wishes: searchIn('wishes') },
    addPlace: page.locator('#btn-draft-add-place'),
    useLocation: page.locator('#btn-draft-use-location'),
    hours: page.locator('#first-draft-hours'),
    show: page.locator('#btn-show-draft'),
    status: page.locator('#first-draft-status'),
    problem: page.locator('#first-draft-problem'),
    solve: page.locator('#btn-draft-solve'),
    result: {
      summary: page.locator('#first-draft-summary'),
      days: root.getByTestId('draft-day'),
      ferry: page.locator('#first-draft-ferry'),
      towns: page.locator('#first-draft-towns'),
      error: page.locator('#first-draft-error'),
      create: page.locator('#btn-create-draft'),
      change: page.locator('#btn-change-draft'),
    },
  };
  const interactions = {
    open: async () => {
      await locators.entry.click();
      await root.waitFor();
    },
    pick: async (question: Question, name: string) => {
      await searchIn(question).fill(name);
      await searchIn(question).press('Enter');
      await box(question).getByTestId('planner-place').first().click();
    },
    remove: (name: string) =>
      root.getByRole('listitem').filter({ hasText: name }).getByRole('button').click(),
    divideBy: async (division: { hours: number } | { days: number }) => {
      if ('hours' in division) await locators.hours.selectOption(String(division.hours));
      else await page.locator('#first-draft-day-count').selectOption(String(division.days));
    },
  };
  return Object.assign(() => root, { do: interactions, locators });
}
