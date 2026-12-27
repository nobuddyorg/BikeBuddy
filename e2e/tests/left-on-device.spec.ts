import type { Page } from '@playwright/test';
import { expect, mockMe } from '../fixtures/api-mocks';
import { roadTest } from '../fixtures/road-test';
import { dayOf, openTrip, storedTrip } from '../fixtures/trip-journeys';
import { TWELVE_DAYS, WEEKEND } from '../fixtures/trips';

// What the road leaves on a device where the usual order is broken: a late answer, two tabs, another
// rider, a trip that ended early. The usual order is in offline-trip.spec.ts and today.spec.ts.

/** Ended on its second day. */
const ENDED_EARLY = {
  ...WEEKEND,
  id: 'aaaaaaaa-0000-4000-8000-000000000003',
  name: 'Home early',
  days: WEEKEND.days.map((day, index) => (index === 2 ? { ...day, skipped: true as const } : day)),
};
const LATER_TRIP = { ...TWELVE_DAYS, startDate: '2090-06-05' };
const OTHER_RIDER = 'another-rider';

roadTest.use({
  mockAccount: { tours: [], trips: [WEEKEND, ENDED_EARLY, LATER_TRIP] },
  // What fails without a network, a browser reports by itself.
  allowedConsoleErrors: {
    matching: [/net::ERR_INTERNET_DISCONNECTED/, /Failed to fetch/, /status of 409/],
  },
});

const keptIds = (page: Page, { store, riderId }: { store: string; riderId: string }) =>
  page.evaluate<string[]>(`(async () => {
    const { offlineStore } = await import('/ui/offlineStore.js');
    return (await offlineStore['${store}'].of('${riderId}')).map(({ id }) => id);
  })()`);

roadTest('a position that is found after Today was left is forgotten', async ({ on, page }) => {
  await page.addInitScript(`
    Object.defineProperty(navigator, 'geolocation', {
      value: {
        getCurrentPosition(resolve) {
          window.findNow = () => resolve({ coords: { latitude: 48.88, longitude: 7.64, accuracy: 12 } });
        },
      },
    });
  `);
  await openTrip(page, { on, trip: WEEKEND });
  const { today } = on(page);
  const { buttons, emergency, position } = today.locators;
  await buttons.findPosition.click();
  await today.do.showPlan();
  await page.evaluate('window.findNow()');
  await today.do.showToday();
  await expect(position).toBeEmpty();
  await buttons.emergency.click();
  await expect(emergency.call).toBeVisible();
  await expect(emergency.position).toBeEmpty();
});

roadTest('the dates of an exported trip go with the rider', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const { device, tripExport } = on(page);
  await tripExport.do.open();
  await tripExport.do.save(tripExport.locators.calendar);
  await expect.poll(device.exportedTripIds).toEqual([WEEKEND.id]);
  await device.do.forget();
  expect(await device.exportedTripIds()).toEqual([]);
});

roadTest('the numbers of a rider are not shown to another one', async ({ on, page }) => {
  await openTrip(page, { on, trip: WEEKEND });
  const { today } = on(page);
  const { buttons, emergency } = today.locators;
  await today.do.saveNumbers({ breakdown: '+49 000', insurance: '' });
  await expect(emergency.breakdown).toBeVisible();
  // As when the browser needs room: with it goes whose device this is, but not its local storage.
  await page.evaluate(
    `import('/ui/offlineStore.js').then(({ offlineStore }) => offlineStore.clear())`,
  );
  await mockMe(page, { id: OTHER_RIDER });
  await page.goto('about:blank');
  await openTrip(page, { on, trip: WEEKEND });
  await buttons.emergency.click();
  await expect(emergency.call).toBeVisible();
  await expect(emergency.breakdown).toHaveCount(0);
});

roadTest(
  'a copy that is no longer on its own device takes nothing of the next rider along',
  async ({ network, on, page }) => {
    const { device, main, trip } = on(page);
    await openTrip(page, { on, trip: WEEKEND });
    await device.do.keepOpenTrip();
    await network.cut();
    await device.do.startApp();
    await expect(device()).toHaveText('Offline. As of 08:00.');
    // Signed out, and in as somebody else, in another tab that has a photo waiting.
    await page.evaluate(`(async () => {
      const { forgetDevice, offlineStore } = await import('/ui/offlineStore.js');
      const riderId = '${OTHER_RIDER}';
      await forgetDevice();
      await offlineStore.claim(riderId);
      await offlineStore.photos.put({ id: 'photo', riderId, tripId: 'trip', dayId: 'day' });
    })()`);
    await mockMe(page, { id: OTHER_RIDER });
    await network.restore();
    await main.do.showPage();
    await expect(trip()).toBeHidden();
    // What is asked while the page starts over gets no answer.
    await expect(async () => {
      expect(await keptIds(page, { store: 'photos', riderId: OTHER_RIDER })).toEqual(['photo']);
    }).toPass();
  },
);

roadTest('a trip that ended early goes seven days after its end', async ({ page, weatherApi }) => {
  // A week after 4 June, which was to be its last day.
  await weatherApi.setClock('2090-06-11T08:00:00+02:00');
  await page.goto('/');
  await expect
    .poll(() => keptIds(page, { store: 'trips', riderId: 'local-dev-user' }))
    .toContain(LATER_TRIP.id);
  expect(await keptIds(page, { store: 'trips', riderId: 'local-dev-user' })).not.toContain(
    ENDED_EARLY.id,
  );
});

roadTest(
  'what two tabs left behind is saved in the order it was typed',
  async ({ collectionApi, network, on, page, weatherApi }) => {
    const { device } = on(page);
    await openTrip(page, { on, trip: WEEKEND });
    await device.do.keepOpenTrip();
    const [first, second] = [await page.context().newPage(), await page.context().newPage()];
    // The names the tabs give themselves, against the order in which they are used.
    for (const [tab, digit] of [
      [first, 'f'],
      [second, '0'],
    ] as const) {
      await tab.addInitScript(
        `crypto.randomUUID = () => '${digit}'.repeat(8) + '-0000-4000-8000-000000000000'`,
      );
    }
    await network.cut();
    await page.goto('about:blank');
    for (const tab of [first, second]) {
      await tab.goto('/');
      await expect(on(tab).device()).toHaveText('Offline. As of 08:00.');
    }
    for (const [tab, note, time] of [
      [first, 'Coffee', '09'],
      [second, 'Cake', '10'],
    ] as const) {
      await weatherApi.setClock(`2090-06-03T${time}:00:00+02:00`);
      await on(tab).roadNote.do.openNote();
      await on(tab).roadNote.do.save(note);
      await expect(on(tab).trip.locators.saveStatus).toHaveText(
        '1 change is waiting for a network.',
      );
    }
    await expect
      .poll(
        async () => (await keptIds(first, { store: 'changes', riderId: 'local-dev-user' })).length,
      )
      .toBe(2);
    await first.close();
    await second.close();
    await device.do.startApp();
    await network.restore();
    await on(page).main.do.showPage();
    await expect.poll(() => dayOf(storedTrip(collectionApi, WEEKEND), 2).note).toBe('Coffee\nCake');
  },
);

roadTest.describe('where the browser blocks what keeps the page', () => {
  roadTest.use({ serviceWorkers: 'block' });

  roadTest('a trip does not claim to open without a network', async ({ on, page }) => {
    await openTrip(page, { on, trip: WEEKEND });
    await expect.poll(async () => (await on(page).device.kept()).trips).toBe(3);
    await expect(on(page).device()).toBeHidden();
  });
});
