import type { Page } from '@playwright/test';
import { expect, json, staticTest } from '../fixtures/api-mocks';
import { fakeEntra } from '../fixtures/fake-entra';
import {
  ALPS,
  FOREST,
  RHINE,
  VOSGES,
  account,
  english,
  message,
  openAlps,
  refuseSaves,
  saveElsewhere,
  storedNow,
} from '../fixtures/collection-journeys';
import { gate, type On } from '../fixtures/planner-journeys';

// A collection saves by itself: what the rider hears of it, and that no change is ever lost.

staticTest.use({
  mockAccount: account(),
  allowedConsoleErrors: { matching: [/status of (400|401|404|409|500)/] },
});

async function rename(page: Page, on: On, name: string) {
  await on(page).collection.do.edit();
  await on(page).modal.collection.edit.locators.name.fill(name);
  await on(page).modal.collection.edit.locators.save.click();
  await expect(on(page).collection.locators.title).toHaveText(name);
}

const keptChanges = (page: Page) =>
  page.evaluate(() => sessionStorage.getItem('bb-changed-collections'));

staticTest('says nothing of a quick save', async ({ on, page, collectionApi }) => {
  await openAlps(page, on);
  await rename(page, on, 'Alsace');
  await expect.poll(() => storedNow(collectionApi)?.name).toBe('Alsace');
  await expect(on(page).collection.locators.saveStatus).toHaveText('');
});

staticTest('says that a slow save is under way, then that it is done', async ({ on, page }) => {
  await openAlps(page, on);
  const slow = gate();
  await page.route('**/api/v1/collections/*', async (route) => {
    await slow.opened;
    return route.fallback();
  });
  const { saveStatus } = on(page).collection.locators;
  await rename(page, on, 'Alsace');
  await expect(saveStatus).toHaveText(english['collection.saving']);
  slow.open();
  await expect(saveStatus).toHaveText(english['collection.saved']);
  await expect(saveStatus).toHaveText('');
});

staticTest('tries again by itself until it is saved', async ({ on, page, collectionApi }) => {
  await openAlps(page, on);
  const { saveStatus } = on(page).collection.locators;
  const accept = await refuseSaves(page, { status: 500, error: 'errors.unexpected' });
  await rename(page, on, 'Alsace');
  await expect(saveStatus).toHaveText(english['collection.notSaved']);
  await accept();
  await expect(saveStatus).toHaveText(english['collection.saved']);
  expect(storedNow(collectionApi)).toMatchObject({ name: 'Alsace', revision: 2 });
});

staticTest('takes up after a reload what was not saved', async ({ on, page, collectionApi }) => {
  await openAlps(page, on);
  const accept = await refuseSaves(page, { status: 500, error: 'errors.unexpected' });
  await rename(page, on, 'Alsace');
  await expect(on(page).collection.locators.saveStatus).toHaveText(english['collection.notSaved']);
  await accept();
  await page.reload();
  await expect(on(page).collection.locators.title).toHaveText('Alsace');
  await expect.poll(() => storedNow(collectionApi)?.name).toBe('Alsace');
});

staticTest(
  'shows why a save is refused, and saves with the next change',
  async ({ on, page, collectionApi }) => {
    await openAlps(page, on);
    const { saveStatus } = on(page).collection.locators;
    const accept = await refuseSaves(page, { status: 400, error: 'errors.collectionInvalid' });
    await rename(page, on, 'Alsace');
    await expect(saveStatus).toHaveText(english['errors.collectionInvalid']);
    await accept();
    await on(page).collection.locators.stars.first().click();
    await expect
      .poll(() => storedNow(collectionApi))
      .toMatchObject({ name: 'Alsace', highlights: [{ tourId: RHINE.id }] });
    await expect(saveStatus).not.toHaveText(english['errors.collectionInvalid']);
  },
);

staticTest(
  'keeps both changes when another device made one',
  async ({ on, page, collectionApi }) => {
    await openAlps(page, on);
    saveElsewhere(collectionApi, { name: 'Named elsewhere' });
    await on(page).collection.do.dragTour({ from: 2, to: 0 });

    const { saveStatus, title, tours } = on(page).collection.locators;
    await expect(saveStatus).toHaveText(english['collection.alsoChanged']);
    await expect(title).toHaveText('Named elsewhere');
    await expect(tours.first()).toContainText(FOREST.name);
    expect(storedNow(collectionApi)).toMatchObject({
      name: 'Named elsewhere',
      tourIds: [FOREST.id, RHINE.id, VOSGES.id],
    });
  },
);

staticTest('says which kind of change no longer fits', async ({ on, page, collectionApi }) => {
  await openAlps(page, on);
  saveElsewhere(collectionApi, { tourIds: [RHINE.id, FOREST.id], texts: [] });
  const { collection, modal } = on(page);
  await collection.do.openTourMenu(VOSGES.name);
  await collection.locators.tourMenu.write.click();
  await modal.collection.text.locators.heading.fill('Written too late');
  await modal.collection.text.locators.save.click();

  await expect(collection.locators.saveStatus).toHaveText(english['collection.partlyMerged']);
  await expect(collection.locators.tours).toHaveCount(2);
  expect(storedNow(collectionApi)?.texts).toEqual([]);
});

staticTest(
  'closes the menu of a tour that another device took out',
  async ({ on, page, collectionApi }) => {
    await openAlps(page, on);
    saveElsewhere(collectionApi, { tourIds: [RHINE.id, FOREST.id], texts: [] });
    const { collection } = on(page);
    await collection.do.openTourMenu(VOSGES.name);
    await collection.locators.tourMenu.moveEarlier.click();

    await expect(collection.locators.tours).toHaveCount(2);
    await expect(collection.locators.tourMenu.root).toBeHidden();
    await expect(collection.locators.title).toBeFocused();
  },
);

staticTest(
  'closes a collection that another device deleted',
  async ({ on, page, collectionApi }) => {
    await openAlps(page, on);
    collectionApi.remove(ALPS.id);
    await on(page).collection.locators.stars.first().click();
    await expect(on(page).collection()).toBeHidden();
    await expect(on(page).main.locators.alerts).toContainText(
      message('toast.problemWith', {
        name: ALPS.name,
        problem: english['errors.collectionNotFound'],
      }),
    );
    await expect(on(page).collections.locators.rows).toHaveCount(0);
  },
);

staticTest(
  'keeps on screen what was saved while the collection was read again',
  async ({ on, page, collectionApi }) => {
    const { collection, collections } = on(page);
    const { stars, tours } = collection.locators;
    await openAlps(page, on);
    await collection.do.close();
    const slow = gate();
    await page.route('**/api/v1/collections/*', async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      const { body } = structuredClone(collectionApi.read(ALPS.id));
      await slow.opened;
      return json(route, { body });
    });
    await collections.row(ALPS.name).click();
    await expect(tours).toHaveCount(3);
    await stars.first().click();
    await expect.poll(() => storedNow(collectionApi)?.highlights).toHaveLength(1);

    const answered = page.waitForResponse(
      (response) => response.url().endsWith(ALPS.id) && response.request().method() === 'GET',
    );
    slow.open();
    await (await answered).finished();
    await collection.do.openTourMenu(FOREST.name);

    await expect(stars.first()).toHaveAttribute('aria-pressed', 'true');
    await collection.locators.tourMenu.remove.click();
    await expect.poll(() => storedNow(collectionApi)?.tourIds).toHaveLength(2);
    // The next save was made on the version that is stored.
    expect(storedNow(collectionApi)?.revision).toBe(3);
    await expect(collection.locators.saveStatus).toHaveText('');
  },
);

staticTest(
  'does not list a deleted collection again when its last save is answered',
  async ({ on, page }) => {
    await openAlps(page, on);
    const slow = gate();
    await page.route('**/api/v1/collections/*', async (route) => {
      if (route.request().method() === 'PUT') await slow.opened;
      return route.fallback();
    });
    const isSave = (message: { method(): string }) => message.method() === 'PUT';
    const sent = page.waitForRequest(isSave);
    const answered = page.waitForResponse((response) => isSave(response.request()));
    await on(page).collection.locators.stars.first().click();
    await sent;
    await on(page).collection.do.delete();
    await expect(on(page).collections.locators.rows).toHaveCount(0);

    slow.open();
    await (await answered).finished();

    await expect(on(page).main.locators.toasts).toHaveCount(1);
    await expect(on(page).collections.locators.rows).toHaveCount(0);
  },
);

staticTest('drops nothing at a sign-out without asking', async ({ on, page }) => {
  await openAlps(page, on);
  await refuseSaves(page, { status: 500, error: 'errors.unexpected' });
  await rename(page, on, 'Alsace');
  await on(page).main.do.logout();
  const { confirm } = on(page).modal;
  await expect(confirm()).toContainText(english['collection.unsavedTitle'], { timeout: 10_000 });
  await confirm.do.dismiss();
  await expect(on(page).main.locators.userMenu).toBeVisible();
});

staticTest('leaves nothing behind once the rider agrees', async ({ on, page, collectionApi }) => {
  await openAlps(page, on);
  const accept = await refuseSaves(page, { status: 500, error: 'errors.unexpected' });
  await rename(page, on, 'Alsace');
  await on(page).main.do.logout();
  const { confirm } = on(page).modal;
  await expect(confirm()).toBeVisible({ timeout: 10_000 });
  expect(await keptChanges(page)).toContain('Alsace');
  await confirm.do.confirm();

  await expect(on(page).main.locators.buttons.login).toBeVisible();
  expect(await keptChanges(page)).toBeNull();
  await accept();
  await on(page).main.locators.buttons.login.click();
  await on(page).places.do.showCollections();
  await expect(on(page).collections.row(ALPS.name)).toBeVisible();
  expect(storedNow(collectionApi)?.name).toBe(ALPS.name);
});

/** Renames a collection just as the session ends, and stays signed out. */
async function renameAfterSessionEnded(page: Page, on: On) {
  const entra = await fakeEntra(page);
  await page.route('**/api/v1/health', (route) => json(route, { body: { status: 'ok' } }));
  await page.goto('/');
  const { collections, collection, main } = on(page);
  await main.locators.buttons.login.click();
  await collections.do.open(ALPS.name);
  await expect(collection.locators.tours).toHaveCount(3);
  const accept = await refuseSaves(page, { status: 401, error: 'errors.unauthorized' });
  await rename(page, on, 'Alsace');
  await expect(main.locators.buttons.login).toBeVisible();
  await accept();
  return entra;
}

staticTest('gives changes to no other rider', async ({ on, page, collectionApi }) => {
  const entra = await renameAfterSessionEnded(page, on);
  entra.userId = '44444444-4444-4444-8444-444444444444';
  const { collection, main } = on(page);

  await main.locators.buttons.login.click();

  // The address still names the collection, and the mock has it for every rider.
  await expect(collection.locators.tours).toHaveCount(3);
  await expect(collection.locators.title).toHaveText(ALPS.name);
  expect(storedNow(collectionApi)).toMatchObject({ name: ALPS.name, revision: 1 });
});

staticTest('brings changes back after signing in again', async ({ on, page, collectionApi }) => {
  await renameAfterSessionEnded(page, on);
  const { collection, main } = on(page);
  expect(storedNow(collectionApi)?.name).toBe(ALPS.name);

  await main.locators.buttons.login.click();
  await expect(main.locators.userMenu).toBeVisible();
  await expect(collection.locators.title).toHaveText('Alsace');
  await expect.poll(() => storedNow(collectionApi)?.name).toBe('Alsace');
});
