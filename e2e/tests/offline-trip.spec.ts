import type { Page } from '@playwright/test';
import { expect, mockMe } from '../fixtures/api-mocks';
import { english } from '../fixtures/collection-journeys';
import { roadTest } from '../fixtures/road-test';
import { dayOf, openTrip, saveTripElsewhere, storedTrip } from '../fixtures/trip-journeys';
import { WEEKEND } from '../fixtures/trips';

// A trip on the road: the network is gone, or takes every request and answers none, and nothing that the
// rider did is lost or sent twice. Who is signed in is what offline-sign-in.spec.ts is about.

roadTest.use({
  mockAccount: { tours: [], trips: [WEEKEND] },
  // What fails without a network, a browser reports by itself.
  allowedConsoleErrors: {
    matching: [/net::ERR_INTERNET_DISCONNECTED/, /Failed to fetch/, /status of (404|409)/],
  },
});

const AS_OF = 'Offline. As of 08:00.';
const WAITING = '1 change is waiting for a network.';

/** The saves of a trip this page sends from now on. */
function savesOf(page: Page) {
  let count = 0;
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().includes('/collections/')) count += 1;
  });
  return () => count;
}

roadTest.beforeEach(async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  await on(page).device.do.keepOpenTrip();
});

roadTest(
  'without a network the app starts with the trip that runs, and goes on once it is back',
  async ({ collectionApi, network, on, page }) => {
    const { device, main, places, trip } = on(page);
    const optional = () => dayOf(storedTrip(collectionApi, WEEKEND), 3).optional === true;
    await network.cut();
    await device.do.startApp();
    await expect(device()).toHaveText(AS_OF);
    await expect(trip.locators.title).toHaveText(WEEKEND.name);
    await expect(trip.locators.days).toHaveCount(WEEKEND.days.length);
    await expect(on(page).tripDay(3)()).toContainText('°C');
    await on(page).a11y.check('a trip without a network');

    const { newItems } = places.locators;
    await places.do.openNewMenu();
    await expect(newItems.upload).toHaveAttribute('aria-disabled', 'true');
    await expect(newItems.upload).toHaveAccessibleDescription(english['offline.needsNetwork']);
    await newItems.upload.press('Enter');
    await expect(main.locators.toasts).toHaveText(english['offline.needsNetwork']);
    await expect(on(page).modal.upload()).toBeHidden();
    await page.keyboard.press('Escape');

    await on(page).today.do.showPlan();
    // Nobody knows now whether there are any.
    await on(page).tripIdeas.do.switchRiddenRoads();
    await expect(main.locators.alerts).toHaveText(english['map.loadErrorTitle']);
    await on(page).tripDay(3).do.choose('optional');
    await expect(trip.locators.saveStatus).toHaveText(WAITING);
    const saves = savesOf(page);
    await network.restore();
    await expect.poll(optional).toBe(true);
    await expect(device()).toContainText('Ready offline');
    await expect(trip.locators.saveStatus).not.toHaveText(WAITING);
    await expect(device.locators.needsNetwork).toHaveCount(0);
    expect(saves()).toBe(1);
  },
);

roadTest(
  'a form that needs a network is not sent from its field either, and says so once',
  async ({ network, on, page }) => {
    const { main, places } = on(page);
    const { upload } = on(page).modal;
    await places.do.start('upload');
    await upload.do.dropGpx('ride.gpx');
    await network.cut();
    await expect(upload.locators.buttons.submit).toHaveAttribute('aria-disabled', 'true');

    await upload.locators.name.press('Enter');
    await upload.locators.name.press('Enter');

    await expect(main.locators.toasts).toHaveText(english['offline.needsNetwork']);
    await expect(upload()).toBeVisible();
    await expect(upload.locators.error).toBeHidden();
  },
);

roadTest(
  'a trip without a network can be closed and opened again',
  async ({ network, on, page }) => {
    const { collections, device, map, trip, trips } = on(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await network.cut();
    await device.do.startApp();
    await expect(device()).toHaveText(AS_OF);
    await expect(map.locators.loadError).toBeHidden();
    await trip.do.close();
    // Said once, and by nothing else on the page.
    await expect(collections.locators.offline).toBeVisible();
    await expect(map.locators.loadError).toBeHidden();
    await trips.row(WEEKEND.name).click();
    await expect(device()).toHaveText(AS_OF);
    await expect(map.locators.loadError).toBeHidden();
  },
);

roadTest(
  'a network that takes requests and answers none shows the trip all the same',
  async ({ collectionApi, network, on, page }) => {
    const { device } = on(page);
    await network.hang();
    await device.do.startApp();
    await expect(device()).toHaveText(AS_OF);
    await on(page).today.do.showPlan();
    await on(page).tripDay(3).do.choose('optional');
    await expect(on(page).trip.locators.saveStatus).toHaveText(WAITING);
    // The browser says nothing when such a network answers again, but a rider looks at the phone.
    await network.restore();
    await on(page).main.do.showPage();
    await expect
      .poll(() => dayOf(storedTrip(collectionApi, WEEKEND), 3).optional === true)
      .toBe(true);
  },
);

roadTest(
  'a change is sent once, whichever tab it was made in',
  async ({ collectionApi, network, on, page }) => {
    const { device, trip } = on(page);
    const other = await page.context().newPage();
    await network.cut();
    await other.goto('/');
    await on(other).today.do.showPlan();
    await on(other).tripDay(1).do.choose('optional');
    await expect(on(other).trip.locators.saveStatus).toHaveText(WAITING);

    // The other tab is there to send it itself.
    await device.do.startAppInNewTab();
    await expect(device()).toHaveText(AS_OF);
    await expect(trip.locators.saveStatus).toBeEmpty();
    await expect(on(page).tripDay(1)()).not.toContainText('Optional');

    await other.close();
    await device.do.startAppInNewTab();
    await expect(trip.locators.saveStatus).toHaveText(WAITING);
    await expect(on(page).tripDay(1)()).toContainText('Optional');

    // Meanwhile something else was changed on another device.
    const note = 'From the desk';
    saveTripElsewhere(collectionApi, {
      trip: WEEKEND,
      change: { days: WEEKEND.days.map((day) => ({ ...day, note })) },
    });
    await network.restore();
    await expect
      .poll(() => {
        const { days, recentSaveIds } = storedTrip(collectionApi, WEEKEND);
        return [days[0].optional, days[0].note, recentSaveIds.length];
      })
      .toEqual([true, note, 2]);
    await expect.poll(async () => (await device.kept()).changes).toBe(0);
  },
);

roadTest(
  'a trip that is deleted elsewhere goes from this device as well',
  async ({ collectionApi, network, on, page }) => {
    const { device } = on(page);
    await network.cut();
    await device.do.startApp();
    await expect(device()).toHaveText(AS_OF);
    collectionApi.remove(WEEKEND.id);
    await network.restore();
    await expect(on(page).trip()).toBeHidden();
    await expect.poll(async () => (await device.kept()).trips).toBe(0);
  },
);

roadTest(
  'signing out asks for what waits, and leaves nothing on this device',
  async ({ network, on, page }) => {
    const { device, main, trip } = on(page);
    const { confirm } = on(page).modal;
    await network.cut();
    await on(page).today.do.showPlan();
    await on(page).tripDay(1).do.choose('optional');
    await expect(trip.locators.saveStatus).toHaveText(WAITING);
    await main.do.logout();
    await expect(confirm.locators.message).toContainText(WEEKEND.name);
    await confirm.do.dismiss();
    expect(await device.kept()).toMatchObject({ trips: 1, changes: 1 });

    await on(page).modal.profile.do.logout();
    await confirm.do.confirm();
    await expect(main.locators.buttons.login).toBeVisible();
    expect(await device.kept()).toMatchObject({ riderId: '', trips: 0, changes: 0 });
  },
);

roadTest('another rider is shown nothing of it', async ({ collectionApi, on, page }) => {
  const { device } = on(page);
  await mockMe(page, { id: 'another-rider' });
  // Nothing of the first asks for it any more.
  await page.goto('about:blank');
  collectionApi.remove(WEEKEND.id);
  await device.do.startApp();
  await expect(on(page).main.locators.userMenu).toBeVisible();
  await expect.poll(device.kept).toMatchObject({ riderId: 'another-rider', trips: 0 });
});

roadTest(
  'without the network another rider is not let in either',
  async ({ collectionApi, network, on, page }) => {
    const { device } = on(page);
    await network.cut();
    await device.do.startApp();
    await expect(device()).toHaveText(AS_OF);
    await mockMe(page, { id: 'another-rider' });
    // The server has it for the first rider only.
    collectionApi.remove(WEEKEND.id);
    const startsOver = page.waitForEvent('load');
    // Its answer decides, not the copy: the page starts over.
    await network.restore();
    await startsOver;
    // What is asked while the page starts over gets no answer.
    await expect(async () => {
      expect(await device.kept()).toMatchObject({ riderId: 'another-rider', trips: 0 });
    }).toPass();
    await expect(on(page).trip()).toBeHidden();
  },
);

roadTest('a browser that keeps nothing says so, and works', async ({ collectionApi, on, page }) => {
  await page.addInitScript(() => {
    // As with a full disk: what is there can still be read.
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('No space', 'QuotaExceededError');
    };
  });
  await openTrip(page, { on, trip: { ...WEEKEND } });
  await expect(on(page).device()).toHaveText(english['offline.notKept']);
  await on(page).today.do.showPlan();
  await on(page).tripDay(1).do.choose('optional');
  await expect.poll(() => dayOf(storedTrip(collectionApi, WEEKEND), 1).optional).toBe(true);
});

const GPX = { name: 'Vosges.gpx', text: '<gpx></gpx>' };

roadTest('a GPX file from another app is offered for upload once', async ({ on, page }) => {
  const { device, main } = on(page);
  const { upload } = on(page).modal;
  await device.do.shareFile(GPX);
  await expect(upload.locators.dropzoneFilename).toHaveText(GPX.name);
  await expect(upload.locators.name).toHaveValue('Vosges');
  await expect(upload.locators.buttons.submit).toBeEnabled();
  expect((await device.kept()).sharedFiles).toBe(0);
  await expect(page).toHaveURL('/');

  await page.goto('about:blank');
  await page.goto('/#shared-file');
  await expect(main.locators.alerts).toHaveText(english['shared.gone']);

  await device.do.shareFile({ ...GPX, name: 'holiday.jpg' });
  await expect(main.locators.alerts).toHaveText(english['shared.noGpx']);
});

roadTest('a shared file waits for the sign-in, and no longer', async ({ on, page }) => {
  const { device, main } = on(page);
  await main.do.logout();
  await expect(main.locators.buttons.login).toBeVisible();
  await device.do.shareFile(GPX);
  await expect(main.locators.alerts).toContainText(english['shared.signIn']);
  expect((await device.kept()).sharedFiles).toBe(1);
  await device.do.startApp();
  await expect(main.locators.buttons.login).toBeVisible();
  await expect.poll(async () => (await device.kept()).sharedFiles).toBe(0);
});
