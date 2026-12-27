import { Locator, Page } from '@playwright/test';
import { cardOf } from './dialog-card';

interface RiderRow {
  /** Points to self (the rider's row). */
  (): Locator;
  locators: {
    name: Locator;
    /** Says how much of their space is used. */
    used: Locator;
    /** Gives the rider more space. */
    moreSpace: Locator;
  };
}

/** The page of whoever runs BikeBuddy: riders, places, limits. A dialog with an address, #/admin. */
interface AdminPage {
  /** Points to self (the dialog). */
  (): Locator;
  /** High-level interactions. */
  do: {
    setLimits(limits: { riders: string; megabytes: string }): Promise<void>;
    saveLimits(): Promise<void>;
    togglePause(): Promise<void>;
    retry(): Promise<void>;
    close(): Promise<void>;
  };
  /** The rows showing exactly this name. */
  rider(name: string): RiderRow;
  /** Raw locators. */
  locators: {
    /** The dialog's visible card inside the dimmed overlay. */
    card: Locator;
    title: Locator;
    /** Everything but the title, once it is there. */
    content: Locator;
    /** Why nothing is shown. */
    problem: Locator;
    riderNames: Locator;
    /** How many places are taken, of how many. */
    places: Locator;
    riderLimit: Locator;
    spaceLimit: Locator;
    pause: Locator;
    buttons: {
      saveLimits: Locator;
      retry: Locator;
      close: Locator;
    };
  };
}

export function initAdminPage(page: Page): AdminPage {
  const root = page.locator('#admin-modal');
  const list = page.locator('#admin-riders');
  const locators = {
    card: cardOf(root),
    title: page.locator('#admin-modal-title'),
    content: page.locator('#admin-content'),
    problem: page.locator('#admin-problem-text'),
    riderNames: list.getByTestId('rider-name'),
    places: page.locator('#admin-places'),
    riderLimit: page.locator('#admin-rider-limit'),
    spaceLimit: page.locator('#admin-space-limit'),
    pause: page.locator('#admin-pause'),
    buttons: {
      saveLimits: page.locator('#btn-admin-save-limits'),
      retry: page.locator('#btn-admin-retry'),
      close: page.locator('#btn-close-admin'),
    },
  };
  const rider = (name: string): RiderRow => {
    const row = list
      .getByTestId('rider-row')
      .filter({ has: page.getByTestId('rider-name').getByText(name, { exact: true }) });
    return Object.assign(() => row, {
      locators: {
        name: row.getByTestId('rider-name'),
        used: row.getByTestId('rider-used'),
        moreSpace: row.getByTestId('rider-more-space'),
      },
    });
  };
  const interactions = {
    setLimits: async ({ riders, megabytes }: { riders: string; megabytes: string }) => {
      await locators.riderLimit.fill(riders);
      await locators.spaceLimit.fill(megabytes);
    },
    saveLimits: async () => locators.buttons.saveLimits.click(),
    togglePause: async () => locators.pause.click(),
    retry: async () => locators.buttons.retry.click(),
    close: async () => locators.buttons.close.click(),
  };
  return Object.assign(() => root, { locators, rider, do: interactions });
}
