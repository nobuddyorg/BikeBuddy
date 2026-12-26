import { expect, Locator, Page } from '@playwright/test';
import { initMapView } from './map-view';

interface RainMap {
  /** Points to self (the controls of the rain map at the lower edge of the map). */
  (): Locator;
  /** High-level interactions. */
  do: {
    /** From the button over the map, until every picture of the day is there or could not be had. */
    open(): Promise<void>;
    close(): Promise<void>;
    /** Moves the slider, as '11:30'. */
    goTo(clock: string): Promise<void>;
    /** Waits until nothing loads any more. */
    settle(): Promise<void>;
  };
  /** Raw locators. */
  locators: {
    /** Over the map while the selected day has a picture. */
    button: Locator;
    play: Locator;
    /** The slider; its value is a minute of the day. */
    time: Locator;
    /** What the picture says where the rider is. */
    text: Locator;
    /** How far loading is, or that there is nothing to show. */
    status: Locator;
    credit: Locator;
    close: Locator;
    /** The marker of the rider on the map. */
    rider: Locator;
    /** The rain on the map, a canvas. */
    picture: Locator;
  };
}

export function initRainMap(page: Page): RainMap {
  const root = page.locator('#rain-map');
  const map = page.locator('#map');
  const locators = {
    button: page.locator('#btn-rain-map'),
    play: page.locator('#btn-rain-play'),
    time: page.locator('#rain-time'),
    text: page.locator('#rain-text'),
    status: page.locator('#rain-status'),
    credit: page.locator('#rain-credit'),
    close: page.locator('#btn-close-rain'),
    rider: map.getByTestId('rain-rider'),
    picture: map.locator('.leaflet-rain-pane canvas'),
  };
  const settle = async () => {
    await initMapView(page).do.settle();
    await expect(locators.status).toHaveAttribute('aria-busy', 'false');
  };
  const interactions = {
    open: async () => {
      await locators.button.click();
      await expect(root).toBeVisible();
      await settle();
    },
    close: async () => {
      await locators.close.click();
      await expect(root).toBeHidden();
    },
    goTo: async (clock: string) => {
      const [hours, minutes] = clock.split(':').map(Number);
      await locators.time.fill(String(hours * 60 + minutes));
    },
    settle,
  };
  return Object.assign(() => root, { locators, do: interactions });
}
