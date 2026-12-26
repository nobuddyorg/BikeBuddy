import { Locator, Page } from '@playwright/test';

interface TripWeather {
  /** Points to self (the line about the weather, once for all days). */
  (): Locator;
  /** Raw locators. */
  locators: {
    /** "As of", or that there is no weather. */
    text: Locator;
    credit: Locator;
    retry: Locator;
  };
  /** The weather of the day in this row: on its card, and once it is opened. */
  day(number: number): {
    /** Symbol and temperature on the card. */
    sky: Locator;
    trend: Locator;
    /** Time, symbol and temperature at each place, in their order. */
    times: Locator;
    /** "More than a week ahead …", or from when on there will be a forecast. */
    note: Locator;
    /** Rain on the way, or that it looks dry. */
    advice: Locator;
    /** Leaves at the drier time. */
    leaveAt: Locator;
  };
}

export function initTripWeather(page: Page): TripWeather {
  const locators = {
    text: page.locator('#trip-weather-text'),
    credit: page.locator('#trip-weather-credit'),
    retry: page.locator('#btn-retry-weather'),
  };
  const day = (number: number) => {
    const card = page
      .locator('#trip-panel')
      .getByTestId('trip-day')
      .nth(number - 1);
    const onCard = card.getByTestId('trip-day-weather');
    return {
      sky: onCard.getByTestId('trip-sky'),
      trend: onCard.getByTestId('trip-day-trend'),
      times: card.getByTestId('trip-stop-time'),
      note: card.getByTestId('trip-weather-note'),
      advice: card.getByTestId('trip-advice'),
      leaveAt: card.getByTestId('trip-leave-at'),
    };
  };
  return Object.assign(() => page.locator('#trip-weather'), { locators, day });
}
