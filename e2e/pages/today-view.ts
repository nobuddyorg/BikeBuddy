import { Locator, Page } from '@playwright/test';

interface TodayStop {
  /** Points to self (the row of the stop). */
  (): Locator;
  /** Its checkbox: ticked once the rider was there. */
  tick: Locator;
  skip: Locator;
  /** When the rider gets there, or that it is left out. */
  meta: Locator;
}

interface TodayView {
  /** Points to self (what an open trip shows while it runs). */
  (): Locator;
  /** The stop with this name. */
  stop(name: string): TodayStop;
  /** High-level interactions. */
  do: {
    /** To the plan of the whole trip. */
    showPlan(): Promise<void>;
    showToday(): Promise<void>;
    /** Opens "Navigate" and takes this app, or the file. */
    navigateWith(app: 'google' | 'apple' | 'gpx'): Promise<void>;
    /** Opens the emergency dialog and its form, and saves these numbers. */
    saveNumbers(numbers: { breakdown: string; insurance: string }): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    title: Locator;
    message: Locator;
    warnings: Locator;
    stops: Locator;
    next: { root: Locator; label: Locator; name: Locator; figures: Locator; estimate: Locator };
    hotel: { root: Locator; name: Locator; checkIn: Locator; arrival: Locator; call: Locator };
    position: Locator;
    navigateHint: Locator;
    buttons: {
      showToday: Locator;
      showPlan: Locator;
      /** Without an app that was chosen before, or with the file. */
      navigate: Locator;
      /** To the app that was chosen before. */
      navigateLink: Locator;
      changeNavigation: Locator;
      straightToEnd: Locator;
      putStopsBack: Locator;
      findPosition: Locator;
      tell: Locator;
      emergency: Locator;
      endHere: Locator;
    };
    navigation: { root: Locator; hint: Locator; google: Locator; apple: Locator; gpx: Locator };
    emergency: {
      root: Locator;
      call: Locator;
      breakdown: Locator;
      insurance: Locator;
      error: Locator;
      position: Locator;
      findPosition: Locator;
      close: Locator;
    };
    telling: {
      root: Locator;
      arrival: Locator;
      position: Locator;
      status: Locator;
      message: Locator;
    };
  };
}

export function initTodayView(page: Page): TodayView {
  const root = page.locator('#today');
  const buttons = {
    showToday: page.locator('#btn-trip-today'),
    showPlan: page.locator('#btn-trip-plan'),
    navigate: page.locator('#btn-navigate'),
    navigateLink: page.locator('#navigate-link'),
    changeNavigation: page.locator('#btn-change-navigation'),
    straightToEnd: page.locator('#btn-straight-to-end'),
    putStopsBack: page.locator('#btn-put-stops-back'),
    findPosition: page.locator('#btn-find-position'),
    tell: page.locator('#btn-tell'),
    emergency: page.locator('#btn-emergency'),
    endHere: page.locator('#btn-today-end-here'),
  };
  const navigation = {
    root: page.locator('#navigate-modal'),
    hint: page.locator('#navigate-hint'),
    google: page.locator('#btn-navigate-google'),
    apple: page.locator('#btn-navigate-apple'),
    gpx: page.locator('#btn-navigate-gpx'),
  };
  const emergencyRoot = page.locator('#emergency-modal');
  const emergency = {
    root: emergencyRoot,
    call: page.locator('#emergency-call'),
    breakdown: emergencyRoot.getByTestId('emergency-breakdown'),
    insurance: emergencyRoot.getByTestId('emergency-insurance'),
    error: page.locator('#emergency-error'),
    position: page.locator('#emergency-position'),
    findPosition: page.locator('#btn-emergency-position'),
    close: page.locator('#btn-close-emergency'),
  };
  const locators = {
    title: page.locator('#today-title'),
    message: page.locator('#today-message'),
    warnings: page.locator('#today-warnings'),
    stops: root.getByTestId('today-stop'),
    next: {
      root: page.locator('#today-next'),
      label: page.locator('#today-next-label'),
      name: page.locator('#today-next-name'),
      figures: page.locator('#today-next-figures'),
      estimate: page.locator('#today-estimate'),
    },
    hotel: {
      root: page.locator('#today-hotel'),
      name: page.locator('#today-hotel-name'),
      checkIn: page.locator('#today-hotel-check-in'),
      arrival: page.locator('#today-hotel-arrival'),
      call: page.locator('#today-hotel-call'),
    },
    position: page.locator('#today-position'),
    navigateHint: page.locator('#today-navigate-hint'),
    buttons,
    navigation,
    emergency,
    telling: {
      root: page.locator('#tell-modal'),
      arrival: page.locator('#btn-tell-arrival'),
      position: page.locator('#btn-tell-position'),
      status: page.locator('#tell-status'),
      message: page.locator('#tell-message'),
    },
  };
  const stop = (name: string): TodayStop => {
    const row = locators.stops.filter({ hasText: name });
    return Object.assign(() => row, {
      tick: row.getByTestId('today-tick'),
      skip: row.getByTestId('today-skip'),
      meta: row.getByTestId('today-stop-meta'),
    });
  };
  const interactions = {
    showPlan: () => buttons.showPlan.click(),
    showToday: () => buttons.showToday.click(),
    async navigateWith(app: 'google' | 'apple' | 'gpx') {
      await buttons.navigate.click();
      await navigation[app].click();
    },
    async saveNumbers(numbers: { breakdown: string; insurance: string }) {
      await buttons.emergency.click();
      await page.locator('#btn-edit-emergency-numbers').click();
      await page.locator('#emergency-breakdown').fill(numbers.breakdown);
      await page.locator('#emergency-insurance').fill(numbers.insurance);
      await page.locator('#emergency-form').getByRole('button').click();
    },
  };
  return Object.assign(() => root, { stop, do: interactions, locators });
}
