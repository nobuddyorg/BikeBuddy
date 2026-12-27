import type { Route } from '@playwright/test';
import { expect, json, mockCollection, mockPlan, staticTest } from '../fixtures/api-mocks';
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
  saveElsewhere,
  storedNow,
} from '../fixtures/collection-journeys';
import { gate, PLAN_URL } from '../fixtures/planner-journeys';
import { OVER, WEEKEND } from '../fixtures/trips';

// The page of collections, and every way into one.

const PLAN = mockPlan({ id: '33333333-3333-4333-8333-333333333333', name: 'Swabian Alb' });

staticTest.describe('an account without a collection', () => {
  staticTest.use({
    mockAccount: { tours: account().tours },
    allowedConsoleErrors: { matching: [/net::ERR_FAILED/, /Failed to fetch/] },
  });

  staticTest.beforeEach(async ({ on, page }) => {
    await page.goto('/');
    await expect(on(page).list.locators.count).toHaveText('4');
  });

  staticTest('says how to make one', async ({ on, page }) => {
    await on(page).places.do.showCollections();
    const { empty, loadError, buttons } = on(page).collections.locators;
    await expect(empty).toContainText(english['collections.empty']);
    await expect(loadError).toBeHidden();

    await buttons.first.click();

    await expect(on(page).modal.collection.picker()).toBeVisible();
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
    await expect(list.locators.selection.bar).toBeHidden();
    await on(page).places.do.showCollections();
    await expect(collections.row('Summer')).toContainText('2 tours · 160 km');
  });

  staticTest('makes one from an open tour, which then says so', async ({ on, page }) => {
    const { collections, collection, list, modal } = on(page);
    await list.row(VOSGES.name).do.click();
    await expect(collections.locators.ofTour).toBeHidden();
    await on(page).detail.do.collect();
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
      const { collection, list, modal } = on(page);
      const answerAgain = await loseAnswersToNewCollections(page, collectionApi);
      await list.row(VOSGES.name).do.click();
      await on(page).detail.do.collect();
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

staticTest.describe('a new one refused after its dialog closed', () => {
  staticTest.use({ mockAccount: account(), allowedConsoleErrors: { matching: [/status of 409/] } });

  staticTest('says after Back that a new one could not be made', async ({ on, page }) => {
    const answer = gate();
    await page.route('**/api/v1/collections', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      await answer.opened;
      return json(route, { status: 409, body: { error: 'errors.collectionLimit' } });
    });
    await page.goto('/');
    const { main, modal } = on(page);
    await on(page).places.do.start('collection');
    await modal.collection.picker.create('Alps');
    await page.goBack();
    await expect(modal.collection.picker()).toBeHidden();
    answer.open();
    await expect(main.locators.toasts).toContainText('Alps');
    await expect(main.locators.toasts).toContainText(english['errors.collectionLimit']);
  });
});

staticTest.describe('an account with a collection', () => {
  staticTest.use({ mockAccount: account() });

  staticTest(
    'makes an empty one from the heading, and says how to fill it',
    async ({ on, page }) => {
      const { collection, modal } = on(page);
      await page.goto('/');
      await on(page).places.do.start('collection');
      await expect(modal.collection.picker()).toContainText(english['collection.new']);
      await expect(modal.collection.picker.locators.name).toBeFocused();
      await modal.collection.picker.create('Later');

      await expect(collection.locators.title).toHaveText('Later');
      await expect(collection.locators.empty).toHaveText(english['collection.empty']);
      await expect(collection.locators.figures).toHaveText('');
      await collection.locators.buttons.add.click();
      await modal.collection.items.choice(FOREST.name).check();
      await page.keyboard.press('Escape');
      await expect(collection.locators.empty).toBeHidden();
      await expect(collection.locators.buttons.add).toBeFocused();
    },
  );

  staticTest(
    'takes a tour in and out again, each with its own save',
    async ({ on, page, collectionApi }) => {
      const { collections, list, main, modal } = on(page);
      const { picker } = modal.collection;
      await page.goto('/');
      await list.row(TAUNUS.name).do.click();
      await on(page).detail.do.collect();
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
      const { detail, list, main, modal } = on(page);
      const { picker } = modal.collection;
      await page.goto('/');
      const slow = gate();
      await page.route('**/api/v1/collections/*', async (route) => {
        await slow.opened;
        return route.fallback();
      });
      await list.row(TAUNUS.name).do.click();
      await on(page).detail.do.collect();
      await picker.collection(ALPS.name).click();
      await picker.locators.close.click();
      await detail.do.close();
      await list.row(FOREST.name).do.click();
      await on(page).detail.do.collect();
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

  staticTest('does not keep the tours waiting', async ({ on, page }) => {
    await page.route('**/api/v1/collections', () => {});
    await page.goto('/');
    await expect(on(page).list.locators.rows).toHaveCount(4);
  });

  staticTest('is told apart from a trip', async ({ on, page }) => {
    await page.route('**/api/v1/collections', async (route) => {
      const { id, name, tourIds, updatedAt } = ALPS;
      const summary = {
        id,
        name,
        updatedAt,
        tourIds,
        tourCount: tourIds.length,
        kind: 'collection',
      };
      const trip = { ...summary, id: '99999999-9999-4999-8999-999999999999', name: 'Two weeks' };
      return json(route, { body: { collections: [summary, { ...trip, kind: 'trip' }] } });
    });
    await page.goto('/#/collections');

    await expect(on(page).collections.locators.rows).toHaveText([/Vosges and back/]);
  });

  staticTest('counts a tour out that is deleted, until Undo', async ({ on, page }) => {
    await page.goto('/');
    const { collections, collection, detail, list, main, places } = on(page);
    await list.row(FOREST.name).do.click();
    await detail.do.deleteTour();
    await places.do.showCollections();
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

staticTest.describe('the page of collections', () => {
  const { tours } = account();
  const over = { ...OVER, name: 'Last year' };
  staticTest.use({
    mockAccount: {
      tours,
      plans: [PLAN],
      collections: [
        mockCollection({ id: 'c-empty', name: 'Later' }),
        mockCollection({ id: 'c-ridden', name: 'Rhine', tourIds: [RHINE.id] }),
        mockCollection({ id: 'c-partly', name: 'Hills', tourIds: [RHINE.id], planIds: [PLAN.id] }),
      ],
      trips: [over, WEEKEND],
    },
  });

  staticTest(
    'has all of them, what comes next first, or in another order',
    async ({ on, page }) => {
      await page.goto('/#/collections');
      const { cards, count } = on(page).collections.locators;
      await expect(count).toHaveText('5');
      await expect(cards.first()).toContainText(WEEKEND.name);
      await expect(cards.first()).toContainText('Planned');
      await expect(cards.nth(1)).toContainText(/Hills.*2 tours.*1 of 2 ridden/);
      await expect(cards.filter({ hasText: 'Rhine' })).toContainText('Ridden');
      await expect(cards.filter({ hasText: over.name })).toBeVisible();

      await on(page).collections.do.sortBy('name');
      await expect(cards.first()).toContainText('Hills');
      await on(page).a11y.check('the page of collections');
    },
  );

  staticTest.describe('whose other lists are missing', () => {
    staticTest.use({ allowedConsoleErrors: { matching: [/status of 500/] } });

    staticTest('takes nothing in them for deleted', async ({ on, page }) => {
      const tours = gate();
      await page.route('**/api/v1/tours', async (route) => {
        await tours.opened;
        await route.fallback();
      });
      await page.route('**/api/v1/plans', (route) =>
        json(route, { status: 500, body: { error: 'errors.unexpected' } }),
      );
      await page.goto('/#/collections');
      const { collections } = on(page);
      await expect(collections.row('Hills')).toHaveText(/Hills\s*2 tours\s*1 of 2 ridden/);
      await expect(collections.row('Rhine')).toHaveText(/Rhine\s*1 tour\s*Ridden/);

      tours.open();

      await expect(collections.row('Rhine')).toHaveText(/Rhine\s*1 tour · 100 km\s*Ridden/);
      await expect(collections.row('Hills')).toHaveText(/Hills\s*2 tours\s*1 of 2 ridden/);
    });
  });
});

staticTest.describe('planned routes in a collection', () => {
  const LAKE = mockPlan({ id: '44444444-4444-4444-8444-444444444444', name: 'Around the lake' });
  const HILLS = mockCollection({
    ...ALPS,
    name: 'Hills',
    tourIds: [RHINE.id],
    planIds: [PLAN.id],
    texts: [],
  });
  staticTest.use({
    mockAccount: { tours: account().tours, plans: [PLAN, LAKE], collections: [HILLS] },
  });

  staticTest('stand beside the rides, and only these count', async ({ on, page }) => {
    const { collection, collections, map, planner } = on(page);
    // Where the planner takes the place of a head and a map that stay on top.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await collections.do.open(HILLS.name);
    const { dates, figures, progress, tours, tourMenu } = collection.locators;
    await expect(tours).toHaveText([/Along the Rhine.*ridden/, /Swabian Alb.*planned/]);
    await expect(figures).toContainText('2 tours');
    await expect(figures).toContainText(/100 of \d+ km ridden/);
    await expect(progress).toHaveText('1 of 2 ridden');
    await expect(dates).toHaveText('1 Jun 2026');
    await expect(map()).toHaveAttribute('data-lines', '2');
    await expect(map()).toHaveAttribute('data-planned-lines', '1');
    await on(page).a11y.check('a collection with a planned route');

    await collection.do.openTourMenu(RHINE.name);
    await expect(tourMenu.ridden).toBeHidden();
    await expect(tourMenu.write).toBeVisible();
    await page.keyboard.press('Escape');
    await collection.do.openTourMenu(PLAN.name);
    await expect(tourMenu.ridden).toBeVisible();
    await expect(tourMenu.write).toBeHidden();

    await tourMenu.open.click();
    await expect(planner.locators.title).toHaveText(PLAN.name);
    await planner.do.close();
    await expect(collection.tour(PLAN.name)).toBeFocused();
    await expect(map()).toHaveAttribute('data-lines', '2');
  });

  staticTest(
    'are there as they were last saved, here or on another device',
    async ({ on, page, collectionApi, planApi }) => {
      const { collection, collections, map, planCard, planner } = on(page);
      await page.goto('/#/collections');
      await expect(collections.row(HILLS.name)).toBeVisible();
      const elsewhere = { ...LAKE, id: '55555555-5555-4555-8555-555555555555', name: 'Made later' };
      planApi.create(elsewhere);
      saveElsewhere(collectionApi, { planIds: [PLAN.id, elsewhere.id] });

      await collections.do.open(HILLS.name);
      await expect(collection.locators.tours).toHaveText([/Rhine/, /Made later/, /Alb/]);

      await collection.do.openTourMenu(PLAN.name);
      await collection.locators.tourMenu.open.click();
      await planCard.do.edit();
      // As many points as before, as the lines of any two long routes have.
      const points = PLAN.route?.points.map(([, lon]) => [RHINE.heatmapData?.[0][0], lon]);
      await page.route(PLAN_URL, (route) =>
        json(route, { body: { ...PLAN.route, points, distanceKm: 222 } }),
      );
      await planner.do.allowAnyRoad();
      await expect(planner()).toContainText('222');
      const answer = gate();
      await page.route(`**/api/v1/collections/${HILLS.id}`, async (route) => {
        await answer.opened;
        await route.fallback();
      });
      await planner.do.save();
      await planner.do.close();
      await expect(collection.tour(PLAN.name)).toContainText('222 km');
      await expect(map()).toHaveAttribute('data-lines', '3');
      answer.open();
      // The plan now leads along the ride.
      const { discs } = map.locators;
      await expect
        .poll(async () => {
          await map.do.settle();
          const [ride, plan] = [await discs.nth(0).boundingBox(), await discs.nth(2).boundingBox()];
          return Math.abs((ride?.y ?? 0) - (plan?.y ?? Infinity));
        })
        .toBeLessThan(30);
    },
  );

  staticTest('are ticked in one dialog with the rides', async ({ on, page, collectionApi }) => {
    const { collection, collections, main, modal } = on(page);
    const { items } = modal.collection;
    await page.goto('/');
    await collections.do.open(HILLS.name);
    await collection.locators.buttons.add.click();
    await expect(items.locators.ridden).toBeFocused();
    await expect(items.choice(RHINE.name)).toBeChecked();
    await items.locators.search.fill('forest');
    await expect(items.locators.choices).toHaveCount(1);
    await items.choice(FOREST.name).check();
    await items.locators.search.fill('nowhere');
    await expect(items.locators.none).toContainText('nowhere');
    await items.locators.search.clear();
    await on(page).a11y.check('the rides and plans to add');

    await items.locators.ridden.press('ArrowLeft');
    await expect(items.locators.planned).toBeFocused();
    await items.choice(LAKE.name).check();
    await items.choice(PLAN.name).uncheck();
    await expect.poll(() => storedNow(collectionApi)?.planIds).toEqual([LAKE.id]);
    await main.do.undo();
    await expect(items.choice(PLAN.name)).toBeChecked();
    await page.keyboard.press('Escape');

    await expect(items()).toBeHidden();
    await expect(collection.locators.buttons.add).toBeFocused();
    await expect(collection.locators.tours).toHaveCount(4);
    await expect(collection.locators.progress).toHaveText('2 of 4 ridden');
    expect(storedNow(collectionApi)?.tourIds).toEqual([RHINE.id, FOREST.id]);
  });

  staticTest(
    'go in from the list and from an open plan, and stand where they are put',
    async ({ on, page, collectionApi }) => {
      const { collection, collections, list, main, modal, planCard, planner, plans } = on(page);
      const { picker } = modal.collection;
      const { buttons } = collections.locators;
      await page.goto('/');
      await plans.do.open(LAKE.name);
      await planner.do.openMenu();
      await buttons.collectPlan.click();
      await expect(picker()).toContainText(LAKE.name);
      await picker.collection(HILLS.name).check();
      await expect.poll(() => storedNow(collectionApi)?.planIds).toEqual([PLAN.id, LAKE.id]);
      await picker.locators.close.click();
      await expect(planner.locators.buttons.menu).toBeFocused();
      await planner.do.close();

      await list.do.enterSelectMode();
      await plans.row(LAKE.name).click();
      await buttons.collectSelected.click();
      await expect(picker.collection(HILLS.name)).toBeChecked();
      await picker.locators.close.click();

      await collections.do.open(HILLS.name);
      const { tours, buttons: own } = collection.locators;
      await expect(tours).toHaveText([/Rhine/, /lake/, /Alb/]);
      await collection.do.dragTour({ from: 2, to: 0 });
      await expect(tours).toHaveText([/Alb/, /Rhine/, /lake/]);
      await expect
        .poll(() => storedNow(collectionApi)?.itemOrder)
        .toEqual([PLAN.id, RHINE.id, LAKE.id]);

      // Its card lies on the map, beside the collection.
      await collection.do.openTourMenu(PLAN.name);
      await collection.locators.tourMenu.open.click();
      await expect(planCard.locators.name).toHaveText(PLAN.name);
      await planCard.do.collect();
      await expect(picker.collection(HILLS.name)).toBeChecked();
      await picker.locators.close.click();
      await expect(planCard.locators.buttons.menu).toBeFocused();
      await planCard.do.close();
      await expect(collection.tour(PLAN.name)).toBeFocused();

      await collection.do.openTourMenu(PLAN.name);
      await collection.locators.tourMenu.remove.click();
      await expect(tours).toHaveText([/Rhine/, /lake/]);
      await main.do.undo();
      await expect(tours).toHaveText([/Alb/, /Rhine/, /lake/]);
      await own.menu.click();
      await own.sortByDate.click();
      await expect(tours).toHaveText([/Rhine/, /lake/, /Alb/]);
    },
  );
});

staticTest.describe('a collection and a trip', () => {
  staticTest.use({ mockAccount: { ...account(), trips: [WEEKEND] } });

  staticTest('have their panels loaded before the first tap', async ({ on, page }) => {
    const panels: string[] = [];
    page.on('requestfinished', (request) => {
      const [, panel] = /\/ui\/(tripPanel|collectionPanel)\.js$/.exec(request.url()) ?? [];
      if (panel) panels.push(panel);
    });
    await page.goto('/');
    await expect(on(page).list.locators.rows).toHaveCount(4);
    expect(panels).toEqual([]);
    await on(page).places.do.showCollections();
    await expect.poll(() => [...panels].sort()).toEqual(['collectionPanel', 'tripPanel']);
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
    const { collections, list, modal, places } = on(page);
    await expect(list.locators.rows).toHaveCount(4);

    // Else a rider would take them for gone, and make them anew.
    const { picker } = modal.collection;
    await list.row(TAUNUS.name).do.click();
    await on(page).detail.do.collect();
    await expect(picker.locators.error).toHaveText(english['collections.loadError']);
    await picker.locators.close.click();

    await places.do.showCollections();
    await expect(collections.locators.loadError).toContainText(english['collections.loadError']);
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
    const { modal } = on(page);
    await on(page).places.do.start('collection');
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
    await collections.do.open(ALPS.name);
    await expect(main.locators.toasts).toHaveCount(1);
    await expect(collection()).toBeHidden();

    await on(page).places.do.showTours();
    await list.row(RHINE.name).do.click();
    await expect(map()).toHaveAttribute('data-route-lines', '1');
    await detail.do.close();

    await expect(map()).toHaveAttribute('data-route-lines', '4');
    expect(new URL(page.url()).hash).toBe('');
  });
});
