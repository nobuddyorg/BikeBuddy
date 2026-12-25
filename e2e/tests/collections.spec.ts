import type { Route } from '@playwright/test';
import { expect, json, mockCollection, staticTest } from '../fixtures/api-mocks';
import {
  ALPS,
  FOREST,
  RHINE,
  TAUNUS,
  VOSGES,
  account,
  english,
  loseAnswersToNewCollections,
  message,
  openAlps,
  storedNow,
} from '../fixtures/collection-journeys';
import { boxOf } from '../geometry';
import { gate } from '../fixtures/planner-journeys';

// The group on top of the ridden tab, and every way into a collection.

staticTest.describe('an account without a collection', () => {
  staticTest.use({
    mockAccount: { tours: account().tours },
    allowedConsoleErrors: { matching: [/net::ERR_FAILED/, /Failed to fetch/] },
  });

  staticTest.beforeEach(async ({ on, page }) => {
    await page.goto('/');
    await expect(on(page).list.locators.count).toHaveText('4');
  });

  staticTest('shows nothing of them', async ({ on, page }) => {
    await expect(on(page).collections()).toBeHidden();
    await expect(on(page).collections.locators.loadError).toBeHidden();
  });

  staticTest('waits for none of their stylesheets', async ({ on, page }) => {
    const sheets: string[] = [];
    page.on('request', (request) => {
      if (/\/css\/(collection|share)/.test(request.url())) sheets.push(request.url());
    });

    await page.reload();

    await expect(on(page).list.locators.count).toHaveText('4');
    expect(sheets).toEqual([]);
  });

  staticTest('makes one from selected tours and opens it', async ({ on, page, collectionApi }) => {
    const { collections, collection, list, modal } = on(page);
    await list.do.enterSelectMode();
    await expect(collections.locators.buttons.collectSelected).toBeDisabled();
    await list.row(FOREST.name).do.click();
    await list.row(RHINE.name).do.click();
    await collections.locators.buttons.collectSelected.click();
    await expect(modal.collection.picker()).toContainText('2 tours');

    await modal.collection.picker.create('Summer');

    await expect(collection.locators.title).toHaveText('Summer');
    await expect(collection.locators.tours).toHaveText([/Along the Rhine/, /Black Forest/]);
    await expect(modal.collection.picker()).toBeHidden();
    expect(collectionApi.stored()).toMatchObject([
      { name: 'Summer', kind: 'collection', order: 'date', tourIds: [FOREST.id, RHINE.id] },
    ]);

    await collection.do.close();
    await expect(collections.row('Summer')).toContainText('2 tours · 160 km');
    await expect(list.locators.selection.bar).toBeHidden();
  });

  staticTest('makes one from an open tour, which then says so', async ({ on, page }) => {
    const { collections, collection, list, modal } = on(page);
    await list.row(VOSGES.name).do.click();
    await expect(collections.locators.ofTour).toBeHidden();
    await collections.locators.buttons.collectTour.click();
    await modal.collection.picker.create('Summer');

    await expect(modal.collection.picker.locators.status).toHaveText('“Summer” created.');
    await expect(modal.collection.picker.collection('Summer')).toBeChecked();
    await modal.collection.picker.locators.close.click();

    await expect(collections.locators.ofTour).toHaveText('In: Summer');
    await collections.locators.linksOfTour.click();
    await expect(collection.locators.title).toHaveText('Summer');
    await expect(on(page).detail()).toBeHidden();
  });

  staticTest(
    'keeps the name when making it fails, and stores it once',
    async ({ on, page, collectionApi }) => {
      const { collections, collection, list, modal } = on(page);
      const answerAgain = await loseAnswersToNewCollections(page, collectionApi);
      await list.row(VOSGES.name).do.click();
      await collections.locators.buttons.collectTour.click();
      await modal.collection.picker.create('Summer');

      await expect(modal.collection.picker.locators.error).toHaveText(english['errors.network']);
      await expect(modal.collection.picker.locators.name).toHaveValue('Summer');

      await answerAgain();
      await modal.collection.picker.locators.create.click();
      await expect(modal.collection.picker.collection('Summer')).toBeChecked();
      await modal.collection.picker.locators.close.click();
      await expect(collection()).toBeHidden();
      expect(collectionApi.stored()).toHaveLength(1);
    },
  );
});

staticTest.describe('an account with a collection', () => {
  staticTest.use({ mockAccount: account() });

  staticTest(
    'makes an empty one from the heading, and says how to fill it',
    async ({ on, page }) => {
      const { collections, collection, modal } = on(page);
      await page.goto('/');
      await collections.locators.buttons.add.click();
      await expect(modal.collection.picker()).toContainText(english['collection.new']);
      await expect(modal.collection.picker.locators.name).toBeFocused();
      await modal.collection.picker.create('Later');

      await expect(collection.locators.title).toHaveText('Later');
      await expect(collection.locators.empty).toContainText(english['collection.emptyHint']);
      await expect(collection.locators.figures).toHaveText('0 tours');
    },
  );

  staticTest(
    'takes a tour in and out again, each with its own save',
    async ({ on, page, collectionApi }) => {
      const { collections, list, main, modal } = on(page);
      const { picker } = modal.collection;
      await page.goto('/');
      await list.row(TAUNUS.name).do.click();
      await collections.locators.buttons.collectTour.click();
      await expect(picker.collection(ALPS.name)).not.toBeChecked();

      await picker.collection(ALPS.name).check();
      await expect(picker.locators.status).toHaveText(
        message('collection.added', { name: ALPS.name }),
      );
      await expect
        .poll(() => storedNow(collectionApi)?.tourIds)
        .toEqual([...ALPS.tourIds, TAUNUS.id]);

      await picker.collection(ALPS.name).uncheck();
      await expect.poll(() => storedNow(collectionApi)?.tourIds).toEqual(ALPS.tourIds);
      await picker.locators.close.click();
      await main.do.undo();
      await expect.poll(() => storedNow(collectionApi)?.tourIds).toContain(TAUNUS.id);
      await expect(collections.locators.ofTour).toHaveText(`In: ${ALPS.name}`);
    },
  );

  staticTest(
    'takes the ticked tour, however late its answer comes',
    async ({ on, page, collectionApi }) => {
      const { collections, detail, list, main, modal } = on(page);
      const { picker } = modal.collection;
      await page.goto('/');
      const slow = gate();
      await page.route('**/api/v1/collections/*', async (route) => {
        await slow.opened;
        return route.fallback();
      });
      await list.row(TAUNUS.name).do.click();
      await collections.locators.buttons.collectTour.click();
      await picker.collection(ALPS.name).click();
      await picker.locators.close.click();
      await detail.do.close();
      await list.row(FOREST.name).do.click();
      await collections.locators.buttons.collectTour.click();
      await expect(picker.collection(ALPS.name)).toBeChecked();

      slow.open();

      await expect(main.locators.toasts).toContainText(
        message('collection.added', { name: ALPS.name }),
      );
      await expect
        .poll(() => storedNow(collectionApi)?.tourIds)
        .toEqual([...ALPS.tourIds, TAUNUS.id]);
      await expect(picker.locators.status).toHaveText('');
    },
  );

  staticTest(
    'shows that only some of the selected tours are in it',
    async ({ on, page, collectionApi }) => {
      const { collections, list, modal } = on(page);
      const { picker } = modal.collection;
      await page.goto('/');
      await list.do.enterSelectMode();
      await list.row(TAUNUS.name).do.click();
      await list.row(RHINE.name).do.click();
      await collections.locators.buttons.collectSelected.click();

      await expect(picker.collection(ALPS.name)).toBeChecked({ indeterminate: true });
      await picker.collection(ALPS.name).click();
      await expect(picker.collection(ALPS.name)).toBeChecked();
      await picker.locators.close.click();

      await expect(list.locators.selection.bar).toBeHidden();
      await expect(list.locators.buttons.selectMode).toBeFocused();
      await expect.poll(() => storedNow(collectionApi)?.tourIds).toHaveLength(4);
    },
  );

  staticTest('is there before the tours, which then stay in place', async ({ on, page }) => {
    await page.route('**/api/v1/collections', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      await route.fallback();
    });
    await page.goto('/');
    const { collections, list } = on(page);
    const firstTour = list.locators.rows.first();
    await firstTour.waitFor();
    const { y } = await boxOf(firstTour);

    await expect(collections.row(ALPS.name)).toBeVisible();
    expect((await boxOf(firstTour)).y).toBe(y);
  });

  staticTest('keeps the tours waiting only so long', async ({ on, page }) => {
    await page.route('**/api/v1/collections', () => {});
    await page.goto('/');
    await expect(on(page).list.locators.rows).toHaveCount(4);
    await expect(on(page).collections()).toBeHidden();
  });

  staticTest('is listed alone where the API names other kinds too', async ({ on, page }) => {
    await page.route('**/api/v1/collections', async (route) => {
      const { id, name, tourIds } = ALPS;
      const summary = { id, name, tourIds, tourCount: tourIds.length, kind: 'collection' };
      const trip = { ...summary, id: '99999999-9999-4999-8999-999999999999', name: 'Two weeks' };
      return json(route, { body: { collections: [summary, { ...trip, kind: 'trip' }] } });
    });
    await page.goto('/');

    await expect(on(page).collections.locators.rows).toHaveText([/Vosges and back/]);
  });

  staticTest('is found by its name', async ({ on, page }) => {
    await page.goto('/');
    const { collections, list } = on(page);
    await expect(collections.row(ALPS.name)).toContainText('3 tours · 240 km');
    await list.do.search('taunus');
    await expect(collections()).toBeHidden();
    await list.do.search('vosges and');
    await expect(collections.row(ALPS.name)).toBeVisible();
  });

  staticTest('counts a tour out that is deleted, until Undo', async ({ on, page }) => {
    await page.goto('/');
    const { collections, collection, detail, list, main } = on(page);
    await list.row(FOREST.name).do.click();
    await detail.do.deleteTour();
    await expect(collections.row(ALPS.name)).toContainText('2 tours · 180 km');

    await collections.row(ALPS.name).click();
    await expect(collection.locators.tours).toHaveText([/Along the Rhine/, /Vosges crest/]);
    await main.do.undo();
    await expect(collection.locators.tours).toHaveCount(3);
  });

  staticTest('is reached by its link and left with Back', async ({ on, page }) => {
    await openAlps(page, on);
    const link = page.url();
    await page.goBack();
    await expect(on(page).collection()).toBeHidden();
    await expect(on(page).collections.row(ALPS.name)).toBeFocused();

    await page.goto('about:blank');
    await page.goto(link);
    await expect(on(page).collection.locators.title).toHaveText(ALPS.name);
    await expect(on(page).collection.locators.tours).toHaveCount(3);
  });
});

staticTest.describe('many collections', () => {
  const names = ['One', 'Two', 'Three', 'Four', 'Five'];
  staticTest.use({
    mockAccount: {
      tours: account().tours,
      collections: names.map((name) => mockCollection({ id: `collection-${name}`, name })),
    },
  });

  staticTest('show the latest three first, and all on request', async ({ on, page }) => {
    await page.goto('/');
    const { rows, buttons } = on(page).collections.locators;
    await expect(rows).toHaveCount(3);
    await expect(buttons.showAll).toHaveText('Show all 5');
    await buttons.showAll.click();
    await expect(rows).toHaveCount(5);
    await expect(buttons.showAll).toBeHidden();
    await expect(rows.nth(3)).toBeFocused();
  });
});

staticTest.describe('collections that do not load', () => {
  staticTest.use({
    mockAccount: account(),
    allowedConsoleErrors: {
      matching: [/status of (409|500)/, /net::ERR_FAILED/, /Failed to fetch/],
    },
  });

  staticTest('leave the tours usable and are read again on request', async ({ on, page }) => {
    const refuse = (route: Route) =>
      json(route, { status: 500, body: { error: 'errors.unexpected' } });
    await page.route('**/api/v1/collections', refuse);
    await page.goto('/');
    const { collections, list, modal } = on(page);
    await expect(collections.locators.loadError).toContainText(english['collection.loadListError']);
    await expect(list.locators.rows).toHaveCount(4);
    await expect(collections()).toBeHidden();

    // Else a rider would take them for gone, and make them anew.
    const { picker } = modal.collection;
    await list.row(TAUNUS.name).do.click();
    await collections.locators.buttons.collectTour.click();
    await expect(picker.locators.error).toHaveText(english['collection.loadListError']);
    await picker.locators.close.click();

    await page.unroute('**/api/v1/collections', refuse);
    await collections.locators.buttons.retry.click();
    await expect(collections.row(ALPS.name)).toBeVisible();
    await expect(collections.locators.loadError).toBeHidden();
  });

  staticTest('say why a new one is refused', async ({ on, page }) => {
    await page.route('**/api/v1/collections', (route) =>
      route.request().method() === 'POST'
        ? json(route, { status: 409, body: { error: 'errors.collectionLimit' } })
        : route.fallback(),
    );
    await page.goto('/');
    const { collections, modal } = on(page);
    await collections.locators.buttons.add.click();
    await modal.collection.picker.create('One too many');
    await expect(modal.collection.picker.locators.error).toHaveText(
      english['errors.collectionLimit'],
    );
    await expect(modal.collection.picker.locators.name).toHaveValue('One too many');
  });

  staticTest('leave the map to the tours when a module is missing', async ({ on, page }) => {
    // The app shows the failure itself; unhandled, it would end this test.
    await page.addInitScript(() =>
      window.addEventListener('unhandledrejection', (event) => event.preventDefault()),
    );
    await page.goto('/');
    const { collection, collections, detail, list, main, map } = on(page);
    await expect(map()).toHaveAttribute('data-route-lines', '4');
    await page.route('**/ui/collectionPanel.js', (route) => route.abort());
    await collections.row(ALPS.name).click();
    await expect(main.locators.toasts).toHaveCount(1);
    await expect(collection()).toBeHidden();

    await list.row(RHINE.name).do.click();
    await expect(map()).toHaveAttribute('data-route-lines', '1');
    await detail.do.close();

    await expect(map()).toHaveAttribute('data-route-lines', '4');
    expect(new URL(page.url()).hash).toBe('');
  });
});
