import { expect, Locator, Page } from '@playwright/test';

/** What the device keeps for a rider on the road, counted. */
interface Kept {
  riderId: string;
  trips: number;
  changes: number;
  sharedFiles: number;
}

interface ThisDevice {
  /** Points to self (the line of an open trip that says what this device has of it). */
  (): Locator;
  /** High-level interactions. */
  do: {
    /** Waits until the page and the open trip are on the device. */
    keepOpenTrip(): Promise<void>;
    /** Opens the app anew, as from the home screen. */
    startApp(): Promise<void>;
    /** Opens the app anew in a tab that knows nothing of the one before. */
    startAppInNewTab(): Promise<void>;
    /** Shares a file to the installed app from another one, as the operating system does. */
    shareFile(file: { name: string; text: string }): Promise<void>;
    /** What a sign-out, the end of the account and another rider's sign-in do to this device. */
    forget(): Promise<void>;
  };
  kept: () => Promise<Kept>;
  /** The trips whose dates went into a calendar. */
  exportedTripIds: () => Promise<string[]>;
  /** Raw locators. */
  locators: {
    /** What says that it needs a network. */
    needsNetwork: Locator;
  };
}

export function initThisDevice(page: Page): ThisDevice {
  const root = page.locator('#trip-offline');
  // Not the address of the trip: whoever starts the app has none.
  const startApp = async () => {
    await page.goto('about:blank');
    // Its pictures of the map may never come.
    await page.goto('/', { waitUntil: 'commit' });
  };
  const interactions = {
    keepOpenTrip: async () => {
      await expect(root).toContainText('Ready offline');
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
    },
    startApp,
    startAppInNewTab: async () => {
      await page.evaluate(() => sessionStorage.clear());
      await startApp();
    },
    shareFile: async ({ name, text }: { name: string; text: string }) => {
      await page.evaluate(
        ([fileName, content]) => {
          const files = new DataTransfer();
          files.items.add(new File([content], fileName, { type: 'application/gpx+xml' }));
          const input = Object.assign(document.createElement('input'), {
            type: 'file',
            name: 'gpx',
          });
          input.files = files.files;
          const form = Object.assign(document.createElement('form'), {
            method: 'POST',
            enctype: 'multipart/form-data',
            action: './?shared-file',
          });
          form.append(input);
          document.body.append(form);
          form.submit();
        },
        [name, text],
      );
      await page.waitForURL((url) => url.pathname === '/' && url.search === '');
    },
    forget: () =>
      page.evaluate<void>(
        `import('/ui/offlineStore.js').then(({ forgetDevice }) => forgetDevice())`,
      ),
  };
  const kept = () =>
    page.evaluate<Kept>(`(async () => {
      const { offlineStore } = await import('/ui/offlineStore.js');
      const riderId = await offlineStore.riderId();
      const count = async (name) => (await offlineStore[name].of(riderId)).length;
      const isShared = await caches.has('bikebuddy-shared-file');
      return {
        riderId,
        trips: await count('trips'),
        changes: await count('changes'),
        sharedFiles: Number(isShared),
      };
    })()`);
  const exportedTripIds = () =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter((key) => key.startsWith('bikebuddy-calendar-'))
        .map((key) => key.replace('bikebuddy-calendar-', '')),
    );
  const locators = { needsNetwork: page.locator('[aria-describedby~="needs-network"]') };
  return Object.assign(() => root, { locators, do: interactions, kept, exportedTripIds });
}
