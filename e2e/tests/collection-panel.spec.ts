import type { Route } from '@playwright/test';
import { expect, json, mockTour, staticTest } from '../fixtures/api-mocks';
import { boxOf } from '../geometry';
import {
  ALPS,
  FOREST,
  RHINE,
  VOSGES,
  account,
  english,
  message,
  openAlps,
  storedNow,
} from '../fixtures/collection-journeys';

// An open collection: what it shows, selecting in the list and on the map, order, texts, name, delete.

const EMPTY_TEXT = { title: '', text: '', quote: '' };

staticTest.use({ mockAccount: account() });

staticTest('shows the sums, the days, the tours and the photos', async ({ on, page }) => {
  await openAlps(page, on);
  const { locators } = on(page).collection;
  await expect(locators.title).toHaveText(ALPS.name);
  await expect(locators.title).toBeFocused();
  await expect(locators.dates).toHaveText(/1\s*–\s*3 Jun 2026/);
  await expect(locators.description).toHaveText(ALPS.description);
  await expect(locators.figures).toContainText('3 tours');
  await expect(locators.figures).toContainText('240 km');
  await expect(locators.figures).toContainText('2,000 m climbed');
  await expect(locators.figures).toContainText('highest point 1,420 m');
  await expect(locators.tours).toHaveText([
    /1.*Along the Rhine.*Tour 1/,
    /2.*Vosges crest.*Tour 2/,
    /3.*Black Forest.*Tour 3/,
  ]);
  await expect(locators.written).toHaveText(/The long day.*Fog, then sun\./);
  await expect(locators.highlights).toHaveCount(4);
  await expect(on(page).map()).toHaveAttribute('data-lines', '3');
  await expect(on(page).main.locators.sidebar).toBeHidden();
});

staticTest(
  'selects in the list and on the map alike, then opens the menu',
  async ({ on, page }) => {
    await openAlps(page, on);
    const { collection, map } = on(page);
    const { tours, tourMenu, status } = collection.locators;

    await map.do.clickLine('south');
    await expect(collection.tour(FOREST.name)).toHaveAttribute('aria-pressed', 'true');
    await expect(status).toHaveText('Tour 3, Black Forest, 60 km');
    await expect(tourMenu.root).toBeHidden();

    await tours.first().click();
    await expect(map()).toHaveAttribute('data-selected-line', RHINE.id);
    await expect(tours.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(collection.tour(FOREST.name)).toHaveAttribute('aria-pressed', 'false');

    await tours.first().click();
    await expect(tourMenu.root).toBeVisible();
    await expect(tourMenu.open).toBeFocused();
    await expect(tourMenu.moveEarlier).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(tourMenu.root).toBeHidden();
    await expect(tours.first()).toBeFocused();
    await expect(collection()).toBeVisible();

    await map.do.clickLine('north');
    await expect(tourMenu.root).toBeVisible();
  },
);

staticTest('opens a tour and comes back to its row', async ({ on, page }) => {
  await openAlps(page, on);
  const { collection, detail, map } = on(page);
  const overview = await map.do.settle();
  await collection.do.openTourMenu(VOSGES.name);
  await collection.locators.tourMenu.open.click();
  await expect(detail.locators.name).toHaveText(VOSGES.name);
  await expect(collection()).toBeVisible();

  // Beside an open tour the list leads from one to the next.
  await collection.tour(FOREST.name).click();
  await expect(detail.locators.name).toHaveText(FOREST.name);

  await detail.do.close();
  await expect(map()).toHaveAttribute('data-lines', '3');
  // The map had gone to the tour by itself; no button here shows them all again.
  await expect(map()).toHaveAttribute('data-zoom', overview);
  await expect(collection.tour(FOREST.name)).toBeFocused();
  await expect(collection.locators.title).toHaveText(ALPS.name);
});

staticTest('is ordered by the grip, and by date again', async ({ on, page, collectionApi }) => {
  await openAlps(page, on);
  const { collection } = on(page);
  const { buttons, tours, status } = collection.locators;
  await buttons.menu.click();
  await expect(buttons.sortByDate).toBeHidden();
  await page.keyboard.press('Escape');

  await collection.do.dragTour({ from: 0, to: 2 });
  await expect(tours).toHaveText([/1.*Vosges crest/, /2.*Black Forest/, /3.*Along the Rhine/]);
  await expect(status).toHaveText('“Along the Rhine” is now number 3.');
  await expect
    .poll(() => storedNow(collectionApi))
    .toMatchObject({ order: 'own', tourIds: [VOSGES.id, FOREST.id, RHINE.id] });

  await buttons.menu.click();
  await buttons.sortByDate.click();
  await expect(tours).toHaveText([/Along the Rhine/, /Vosges crest/, /Black Forest/]);
  await expect.poll(() => storedNow(collectionApi)?.order).toBe('date');
});

staticTest('is ordered without dragging, in the menu', async ({ on, page, collectionApi }) => {
  await openAlps(page, on);
  const { collection } = on(page);
  const { tourMenu, tours } = collection.locators;
  await collection.do.openTourMenu(FOREST.name);
  await expect(tourMenu.moveLater).toBeHidden();
  await tourMenu.moveEarlier.press('Enter');
  await expect(tours.nth(1)).toContainText(FOREST.name);
  await tourMenu.moveEarlier.press('Enter');
  await expect(tours.first()).toContainText(FOREST.name);
  // At the top the button cannot keep the focus.
  await expect(tourMenu.moveLater).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(collection.more(FOREST.name)).toBeFocused();
  await expect
    .poll(() => storedNow(collectionApi)?.tourIds)
    .toEqual([FOREST.id, RHINE.id, VOSGES.id]);
});

staticTest('lets a tour go and takes it back whole', async ({ on, page, collectionApi }) => {
  await openAlps(page, on);
  const { collection, main, map } = on(page);
  const { tours, tourMenu, figures } = collection.locators;
  await collection.do.openTourMenu(VOSGES.name);
  await tourMenu.remove.click();

  await expect(tours).toHaveText([/1.*Along the Rhine/, /2.*Black Forest/]);
  await expect(collection.tour(FOREST.name)).toBeFocused();
  await expect(figures).toContainText('160 km');
  await expect(map()).toHaveAttribute('data-lines', '2');
  await expect
    .poll(() => storedNow(collectionApi))
    .toMatchObject({ tourIds: [RHINE.id, FOREST.id], texts: [] });

  await main.do.undo();
  await expect(tours).toHaveCount(3);
  await expect(collection.locators.written).toContainText('The long day');
  await expect.poll(() => storedNow(collectionApi)?.texts).toEqual(ALPS.texts);
});

staticTest('holds what is written about a tour', async ({ on, page, collectionApi }) => {
  await openAlps(page, on);
  const { collection, modal } = on(page);
  const { text } = modal.collection;
  await collection.do.openTourMenu(RHINE.name);
  await collection.locators.tourMenu.write.click();
  await expect(text()).toContainText('Tour 1 · Along the Rhine');
  await expect(text.locators.heading).toBeFocused();
  await text.locators.heading.fill('Off at last');

  // Closed by mistake, it is still there.
  await text.locators.close.click();
  await expect(collection.locators.written).toHaveCount(1);
  await collection.do.openTourMenu(RHINE.name);
  await collection.locators.tourMenu.write.click();
  await expect(text.locators.heading).toHaveValue('Off at last');
  await text.locators.quote.fill('Faster!');
  await text.locators.save.click();

  await expect(collection.locators.written.first()).toHaveText(/Off at last.*Faster!/);
  await expect
    .poll(() => storedNow(collectionApi)?.texts)
    .toEqual([
      ...ALPS.texts,
      { ...EMPTY_TEXT, tourId: RHINE.id, title: 'Off at last', quote: 'Faster!' },
    ]);
});

staticTest('is renamed and described', async ({ on, page, collectionApi }) => {
  await openAlps(page, on);
  const { collection, collections, modal } = on(page);
  const { edit } = modal.collection;
  await collection.do.edit();
  await expect(edit.locators.name).toHaveValue(ALPS.name);
  await edit.locators.name.fill('   ');
  await edit.locators.save.click();
  await expect(edit()).toBeVisible();

  await edit.locators.name.fill('Alsace');
  await edit.locators.description.fill('');
  await edit.locators.save.click();
  await expect(collection.locators.title).toHaveText('Alsace');
  await expect(collection.locators.description).toBeHidden();
  await expect
    .poll(() => storedNow(collectionApi))
    .toMatchObject({ name: 'Alsace', description: '' });
  await collection.do.close();
  await expect(collections.row('Alsace')).toBeVisible();
});

staticTest('is deleted without its tours, and comes back with Undo', async ({ on, page }) => {
  await openAlps(page, on);
  const { collection, collections, list, main, modal } = on(page);
  await collection.locators.buttons.menu.click();
  await collection.locators.buttons.delete.click();
  await expect(modal.confirm.locators.message).toHaveText(
    message('collection.deleteMessage', { name: ALPS.name }),
  );
  await modal.confirm.do.dismiss();
  await expect(collection()).toBeVisible();

  await collection.do.delete();
  await expect(collection()).toBeHidden();
  await expect(collections.locators.rows).toHaveCount(0);
  await expect(list.locators.rows).toHaveCount(4);
  await main.do.undo();
  await expect(collections.row(ALPS.name)).toBeFocused();
});

staticTest('is deleted for good once Undo has passed', async ({ on, page, collectionApi }) => {
  await openAlps(page, on);
  await on(page).collection.do.delete();
  await on(page).main.do.hidePage();
  await expect.poll(() => collectionApi.stored()).toEqual([]);
  await page.reload();
  await expect(on(page).list.locators.rows).toHaveCount(4);
  await on(page).places.do.showCollections();
  await expect(on(page).collections.locators.empty).toBeVisible();
  await expect(on(page).collections.locators.rows).toHaveCount(0);
});

staticTest.describe('one that does not open', () => {
  staticTest.use({ allowedConsoleErrors: { matching: [/status of (500|404)/] } });

  staticTest('says so, keeps the way back and reads it again', async ({ on, page }) => {
    const refuse = (route: Route) =>
      json(route, { status: 500, body: { error: 'errors.unexpected' } });
    await page.route('**/api/v1/collections/*', refuse);
    await page.goto('/');
    const { collection, collections } = on(page);
    await collections.do.open(ALPS.name);
    await expect(collection.locators.loadError).toContainText(english['collection.loadError']);
    await expect(collection.locators.title).toHaveText(ALPS.name);
    await expect(collection.locators.buttons.menu).toBeHidden();
    await expect(collection.locators.figures).toBeHidden();

    await page.unroute('**/api/v1/collections/*', refuse);
    await collection.locators.buttons.retry.click();
    await expect(collection.locators.tours).toHaveCount(3);
    await expect(collection.locators.loadError).toBeHidden();
  });

  staticTest(
    'goes off the list if another device deleted it',
    async ({ on, page, collectionApi }) => {
      await page.goto('/');
      await on(page).places.do.showCollections();
      await expect(on(page).collections.row(ALPS.name)).toBeVisible();
      collectionApi.remove(ALPS.id);
      await on(page).collections.do.open(ALPS.name);
      await expect(on(page).main.locators.alerts).toContainText(
        english['errors.collectionNotFound'],
      );
      await expect(on(page).collection()).toBeHidden();
      await expect(on(page).collections.locators.rows).toHaveCount(0);
    },
  );
});

staticTest.describe('on a phone', () => {
  staticTest.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  staticTest(
    'keeps the map above the list and follows a finger',
    async ({ on, page, collectionApi }) => {
      await openAlps(page, on);
      const { collection, collections, map } = on(page);
      await expect(map()).toBeInViewport();
      await map.do.touchLine('south');
      await expect(collection.tour(FOREST.name)).toHaveAttribute('aria-pressed', 'true');
      await expect(collection.tour(FOREST.name)).toBeInViewport();

      await collection.do.touchDragTour({ from: 0, to: 1 });
      await expect(collection.locators.tours.first()).toContainText(VOSGES.name);
      await expect
        .poll(() => storedNow(collectionApi)?.tourIds)
        .toEqual([VOSGES.id, RHINE.id, FOREST.id]);

      await collection.do.close();
      await expect(collections.row(ALPS.name)).toBeInViewport();
      await expect(map()).toBeHidden();
    },
  );

  staticTest('opens a tour over it and comes back', async ({ on, page }) => {
    await openAlps(page, on);
    const { collection, detail, map } = on(page);
    const overview = await map.do.settle();
    await collection.tour(RHINE.name).tap();
    await collection.tour(RHINE.name).tap();
    await collection.locators.tourMenu.open.tap();
    await expect(detail.locators.name).toHaveText(RHINE.name);
    await page.goBack();
    await expect(detail()).toBeHidden();
    await expect(collection.tour(RHINE.name)).toBeInViewport();
    // Not at the zoom of the small map in the tour's panel.
    await expect(map()).toHaveAttribute('data-zoom', overview);
    await expect(map()).toHaveAttribute('data-selected-line', RHINE.id);
  });
});

staticTest.describe('on a phone held sideways', () => {
  staticTest.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  staticTest('has the whole menu of a tour below the top bar', async ({ on, page }) => {
    await openAlps(page, on);
    const { collection, detail } = on(page);
    await collection.do.openTourMenu(VOSGES.name);

    // Playwright refuses to tap what something else covers.
    await collection.locators.tourMenu.open.tap();

    await expect(detail.locators.name).toHaveText(VOSGES.name);
  });
});

staticTest.describe('with many more rides', () => {
  const RIDES = Array.from({ length: 8 }, (_, index) =>
    mockTour({
      id: `f6666666-6666-4666-8666-66666666666${index}`,
      name: `Ride ${index + 1}`,
      createdAt: `2026-05-${20 - index}T08:00:00.000Z`,
      distance: 50,
    }),
  );
  staticTest.use({ mockAccount: { ...account(), tours: [...account().tours, ...RIDES] } });

  staticTest('Shift adds a run of them with one save', async ({ on, page, collectionApi }) => {
    const { collection, main, modal } = on(page);
    const { items } = modal.collection;
    const saves: string[] = [];
    page.on('request', (request) => request.method() === 'PUT' && saves.push(request.url()));
    await openAlps(page, on);
    await collection.locators.buttons.add.click();
    // One by hand in between, which stays.
    await items.choice('Ride 1').check();
    await expect.poll(() => storedNow(collectionApi)?.tourIds).toHaveLength(4);
    await items.locators.choices.filter({ hasText: 'Ride 7' }).click({ modifiers: ['Shift'] });
    await expect.poll(() => storedNow(collectionApi)?.tourIds).toHaveLength(10);
    expect(saves).toHaveLength(2);
    await expect(items.choice('Ride 8')).not.toBeChecked();

    // And takes one out, with one Undo.
    await items.choice('Ride 5').click({ modifiers: ['Shift'] });
    await expect(items.choice('Ride 6')).not.toBeChecked();
    await expect.poll(() => storedNow(collectionApi)?.tourIds).toHaveLength(7);
    await main.do.undo();
    await expect(items.choice('Ride 6')).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(collection.locators.tours).toHaveCount(10);
  });
});

staticTest('the lists to add from are as high as the window allows', async ({ on, page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openAlps(page, on);
  const { items } = on(page).modal.collection;
  const height = async () => (await boxOf(items().locator('> *'))).height;
  await on(page).collection.locators.buttons.add.click();
  await expect(items.locators.search).toBeVisible();
  expect(await height()).toBe(1032);
  await items.locators.search.fill('rhine');
  await expect(items.locators.choices).toHaveCount(1);
  expect(await height()).toBe(1032);
  await items.locators.planned.click();
  expect(await height()).toBe(1032);
});

staticTest('a click with Shift marks no text', async ({ on, page }) => {
  await openAlps(page, on);
  const { items } = on(page).modal.collection;
  await on(page).collection.locators.buttons.add.click();
  await items.locators.choices.first().click();
  await items.locators.choices.last().click({ modifiers: ['Shift'] });
  expect(await page.evaluate(() => String(getSelection()))).toBe('');
});
