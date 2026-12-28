import { Locator, Page } from '@playwright/test';
import { initConfirmModal } from './confirm-modal';

interface TripPanel {
  /** Points to self (the open trip). */
  (): Locator;
  /** The card of the day with this number. */
  day(number: number): Locator;
  /** Its head, a button that selects the day and opens it. */
  dayHead(number: number): Locator;
  /** High-level interactions. */
  do: {
    close(): Promise<void>;
    /** Opens the dialog for the first day, sets it and saves. */
    setDate(date: string): Promise<void>;
    /** Opens the dialog and takes the date away. */
    clearDate(): Promise<void>;
    rename(name: string): Promise<void>;
    /** Answers the question as well. */
    delete(): Promise<void>;
    /** Puts it into the archive, which closes it. */
    archive(): Promise<void>;
    takeOutOfArchive(): Promise<void>;
    /** The photos of its rides, to choose one for its card. */
    openCoverPicker(): Promise<void>;
    /** The last change, with the button in the head. */
    undo(): Promise<void>;
    reverse(): Promise<void>;
    /** To the first place that is found. */
    changeStart(text: string): Promise<void>;
    /** Behind the last day; asks at once where it ends. */
    addDay(): Promise<void>;
    /** Settles a hint with its own button. */
    settleHint(text: string): Promise<void>;
    /** Answers the question that is open. */
    choose(answer: string): Promise<void>;
    /** In the dialog that asks for a place: searches and takes the first that is found. */
    findPlace(text: string): Promise<void>;
    /** From the menu of the trip. */
    openDefaults(): Promise<void>;
    /** What applies to every day, by the options of its lists. */
    setMotorwayForAll(km: number): Promise<void>;
    setLongDay(hours: number): Promise<void>;
    avoidForAll(kinds: ('tolls' | 'ferries')[]): Promise<void>;
    writeDay(texts: { title: string; note: string }): Promise<void>;
    addIdea(idea: { name: string; note: string }): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    title: Locator;
    figures: Locator;
    description: Locator;
    /** What saving has to say. */
    saveStatus: Locator;
    /** What a screen reader hears of a selection or a change. */
    status: Locator;
    loadError: Locator;
    /** Says that the trip is shown from its copy on this device. */
    offline: Locator;
    /** All of the days and nights. */
    dayList: Locator;
    days: Locator;
    nights: Locator;
    hints: Locator;
    ideas: Locator;
    toCancel: Locator;
    buttons: {
      undo: Locator;
      menu: Locator;
      chooseCover: Locator;
      /** Puts it into the archive, or takes it out. */
      archive: Locator;
      /** The last entry of the menu: deletes the trip. */
      remove: Locator;
      /** The dates, or "Set a date". */
      date: Locator;
      earlier: Locator;
      later: Locator;
      retry: Locator;
      addDay: Locator;
      allHints: Locator;
      close: Locator;
    };
    /** A question with a button for each answer. */
    choice: { root: Locator; title: Locator; answers: Locator };
    place: { root: Locator; input: Locator };
    idea: { root: Locator; name: Locator; note: Locator; save: Locator; remove: Locator };
    dayMenu: Locator;
    stopMenu: Locator;
    dayDialog: Locator;
    dateDialog: Locator;
    /** "For all days". */
    defaults: { root: Locator; departure: Locator; breaks: Locator };
    moveNight: Locator;
  };
}

export function initTripPanel(page: Page): TripPanel {
  const root = page.locator('#trip-panel');
  const buttons = {
    undo: page.locator('#btn-undo-trip'),
    menu: page.locator('#btn-trip-menu'),
    chooseCover: page.locator('#btn-choose-trip-cover'),
    archive: page.locator('#btn-archive-trip'),
    remove: page.locator('#btn-delete-trip'),
    date: page.locator('#btn-trip-date'),
    earlier: page.locator('#btn-trip-earlier'),
    later: page.locator('#btn-trip-later'),
    retry: page.locator('#btn-retry-trip'),
    addDay: page.locator('#btn-add-trip-day'),
    allHints: page.locator('#btn-all-trip-hints'),
    close: page.locator('#btn-close-trip'),
  };
  const choice = {
    root: page.locator('#trip-choice-modal'),
    title: page.locator('#trip-choice-title'),
    answers: page.locator('#trip-choice-list').getByTestId('trip-choice'),
  };
  const place = {
    root: page.locator('#trip-place-modal'),
    input: page.locator('#trip-place-modal').getByTestId('place-input'),
  };
  const idea = {
    root: page.locator('#trip-idea-modal'),
    name: page.locator('#trip-idea-name'),
    note: page.locator('#trip-idea-note'),
    save: page.locator('#btn-save-trip-idea'),
    remove: page.locator('#btn-remove-trip-idea'),
  };
  const locators = {
    title: page.locator('#trip-title'),
    figures: page.locator('#trip-figures'),
    description: page.locator('#trip-description'),
    saveStatus: page.locator('#trip-save-status'),
    status: page.locator('#trip-status'),
    loadError: page.locator('#trip-load-error'),
    offline: page.locator('#trip-offline'),
    dayList: page.locator('#trip-days'),
    days: root.getByTestId('trip-day'),
    nights: root.getByTestId('trip-night'),
    hints: page.locator('#trip-hint-list').getByTestId('trip-hint'),
    ideas: page.locator('#trip-idea-list').getByTestId('trip-idea'),
    toCancel: page.locator('#trip-to-cancel-list').getByTestId('trip-to-cancel'),
    dayMenu: page.locator('#trip-day-menu'),
    stopMenu: page.locator('#trip-stop-menu'),
    dayDialog: page.locator('#trip-day-modal'),
    dateDialog: page.locator('#trip-date-modal'),
    defaults: {
      root: page.locator('#trip-defaults-modal'),
      departure: page.locator('#trip-default-depart'),
      breaks: page.locator('#trip-default-breaks'),
    },
    moveNight: page.locator('#move-night-modal'),
    choice,
    place,
    idea,
    buttons,
  };
  const day = (number: number) => locators.days.nth(number - 1);
  const openDefaults = async () => {
    await buttons.menu.click();
    await page.locator('#btn-trip-defaults').click();
  };
  const setForAll = async (select: Locator, value: number) => {
    await openDefaults();
    await select.selectOption(String(value));
    await page.locator('#btn-save-trip-defaults').click();
  };
  const findPlace = async (text: string) => {
    await place.input.fill(text);
    await place.input.press('Enter');
    await place.root.getByTestId('planner-place').first().click();
  };
  const toggleArchived = async () => {
    await buttons.menu.click();
    await buttons.archive.click();
  };
  const interactions = {
    archive: toggleArchived,
    takeOutOfArchive: toggleArchived,
    openCoverPicker: async () => {
      await buttons.menu.click();
      await buttons.chooseCover.click();
    },
    close: () => buttons.close.click(),
    setDate: async (date: string) => {
      await buttons.date.click();
      await page.locator('#trip-date-input').fill(date);
      await page.locator('#btn-save-trip-date').click();
    },
    clearDate: async () => {
      await buttons.date.click();
      await page.locator('#btn-trip-no-date').click();
    },
    rename: async (name: string) => {
      await buttons.menu.click();
      await page.locator('#btn-edit-trip').click();
      await page.locator('#collection-edit-name').fill(name);
      await page.locator('#btn-save-collection-edit').click();
    },
    delete: async () => {
      await buttons.menu.click();
      await buttons.remove.click();
      await initConfirmModal(page).do.confirm();
    },
    undo: () => buttons.undo.click(),
    reverse: async () => {
      await buttons.menu.click();
      await page.locator('#btn-reverse-trip').click();
    },
    addDay: () => buttons.addDay.click(),
    settleHint: (text: string) =>
      locators.hints.filter({ hasText: text }).getByRole('button').click(),
    choose: (answer: string) => choice.answers.filter({ hasText: answer }).click(),
    findPlace,
    changeStart: async (text: string) => {
      await buttons.menu.click();
      await page.locator('#btn-trip-start').click();
      await findPlace(text);
    },
    openDefaults,
    setMotorwayForAll: (km: number) => setForAll(page.locator('#trip-default-motorway'), km),
    setLongDay: (hours: number) => setForAll(page.locator('#trip-default-long-day'), hours),
    avoidForAll: async (kinds: ('tolls' | 'ferries')[]) => {
      await openDefaults();
      for (const kind of kinds) await page.locator(`#trip-default-avoid-${kind}`).check();
      await page.locator('#btn-save-trip-defaults').click();
    },
    writeDay: async ({ title, note }: { title: string; note: string }) => {
      await page.locator('#trip-day-title-input').fill(title);
      await page.locator('#trip-day-note').fill(note);
      await page.locator('#btn-save-trip-day').click();
    },
    addIdea: async ({ name, note }: { name: string; note: string }) => {
      await buttons.menu.click();
      await page.locator('#btn-new-trip-idea').click();
      await idea.name.fill(name);
      await idea.note.fill(note);
      await idea.save.click();
    },
  };
  const dayHead = (number: number) => day(number).getByTestId('trip-day-head');
  return Object.assign(() => root, { day, dayHead, locators, do: interactions });
}
