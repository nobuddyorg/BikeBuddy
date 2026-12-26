import type { APIRequestContext } from '@playwright/test';
import { json, PLANNED_ROUTE } from '../fixtures/api-mocks';
import { messagesIn, PLAN_URL, planRouteFromHere } from '../fixtures/planner-journeys';
import { AFTER_UNDO_WINDOW, expect, fullstackTest } from './fullstack-test';
import { gpx, PHOTOS } from './seed';
import { devUserCollections, devUserPlans, devUserTours, letPagesReadPhotos } from './store';

// One journey per way a collection reaches the store or leaves it, and the picture made of it from
// the stored tracks and photos; the screens' own rules are static specs.

const english = messagesIn('en');

const RHINE = 'Along the Rhine';
const VOSGES = 'Vosges crest';
const SUMMER = 'Summer in the hills';

/** 37 km to the east, a point every few hundred metres, as a recorded ride has them. */
const lineAt = (latitude: number) =>
  Array.from({ length: 101 }, (_, index): [number, number] => [latitude, 7.4 + index / 200]);
const RIDES = [
  { name: RHINE, time: '2026-06-01T08:00:00Z', points: lineAt(48.9) },
  { name: VOSGES, time: '2026-06-02T08:00:00Z', points: lineAt(48.5) },
];

const storedNames = async () => (await devUserCollections()).map(({ name }) => name).sort();

/** Renames the only stored collection, as another device of the rider would. */
async function renameOnAnotherDevice(request: APIRequestContext, name: string) {
  const [{ id }] = await devUserCollections();
  const url = `/api/v1/collections/${id}`;
  const { collection } = (await (await request.get(url)).json()) as {
    collection: Record<string, unknown> & { revision: number };
  };
  const { revision, kind, description, order, tourIds, highlights, dismissedImages, texts } =
    collection;
  const response = await request.put(url, {
    data: {
      saveId: crypto.randomUUID(),
      revision,
      collection: {
        kind,
        name,
        description,
        order,
        tourIds,
        highlights,
        dismissedImages,
        texts,
      },
    },
  });
  expect(response.status()).toBe(200);
}

fullstackTest('a collection is made, changed, kept and shared', async ({ on, page, seed }) => {
  await letPagesReadPhotos();
  const [rhineId, vosgesId] = [await seed.tour(RIDES[0]), await seed.tour(RIDES[1])];
  await seed.photo({ tourId: vosgesId, path: PHOTOS.untagged });
  const { collection, collections, list, map, modal } = on(page);
  const { share } = modal;
  await page.goto('/');
  await list.do.enterSelectMode();
  await list.row(RHINE).do.click();
  await list.row(VOSGES).do.click();
  await collections.locators.buttons.collectSelected.click();
  await modal.collection.picker.create(SUMMER);

  await expect(collection.locators.tours).toHaveText([/1.*Along the Rhine/, /2.*Vosges crest/]);
  await expect(map()).toHaveAttribute('data-lines', '2');

  await map.do.settle();
  await map.do.clickLine('south');
  await expect(collection.tour(VOSGES)).toHaveAttribute('aria-pressed', 'true');
  await collection.do.openTourMenu(VOSGES);
  await collection.locators.tourMenu.write.click();
  await modal.collection.text.locators.heading.fill('Fog, then sun');
  await modal.collection.text.locators.save.click();
  await collection.locators.stars.first().click();
  await collection.do.dragTour({ from: 1, to: 0 });

  await expect.poll(devUserCollections).toMatchObject([
    {
      name: SUMMER,
      order: 'own',
      tourIds: [vosgesId, rhineId],
      highlights: [{ tourId: vosgesId }],
      texts: [{ tourId: vosgesId, title: 'Fog, then sun', text: '', quote: '' }],
    },
  ]);

  await page.reload();
  await expect(collection.locators.title).toHaveText(SUMMER);
  await expect(collection.locators.tours).toHaveText([/1.*Vosges crest/, /2.*Along the Rhine/]);
  await expect(collection.locators.written).toHaveText('Fog, then sun');

  await collection.locators.buttons.share.click();
  await expect(share.locators.preview).toHaveAccessibleName(
    /^Preview, Summer in the hills, 1\s*–\s*2 Jun 2026, Tours 2, Distance \d+ km$/,
  );
  await expect(share.locators.photos).toHaveCount(2);
  // The stored photo itself is on it.
  await expect(share.locators.error).toBeHidden();
  expect(await share.picture.drawnAround({ x: 540, y: 60 }, 20)).toBeGreaterThan(1000);
  const download = page.waitForEvent('download');
  await share.do.submit();
  expect((await download).suggestedFilename()).toBe('Summer_in_the_hills.png');
});

fullstackTest(
  'planned routes wait beside a ride until an uploaded one takes the place of its plan',
  async ({ on, page, seed }) => {
    const { collection, collections, main, map, modal, places, planner, plans, tabs } = on(page);
    const { upload, ridden } = modal;
    const { items } = modal.collection;
    await page.goto('/');
    for (const { name, latitude } of [
      { name: 'Stelvio Pass', latitude: 46.5 },
      { name: 'Furka Pass', latitude: 47.1 },
    ]) {
      const route = { ...PLANNED_ROUTE, points: lineAt(latitude) };
      await page.route(PLAN_URL, (answer) => json(answer, { body: route }));
      await planRouteFromHere(page, on);
      await planner.do.setName(name);
      await planner.do.save();
      await expect(planner.locators.save.status).toHaveText(english['toast.planSaved']);
      await planner.do.close();
    }
    const idOf = Object.fromEntries((await devUserPlans()).map(({ name, id }) => [name, id]));
    const [stelvioId, furkaId] = [idOf['Stelvio Pass'], idOf['Furka Pass']];
    const rhineId = await seed.tour(RIDES[0]);
    await page.reload();
    await places.do.start('collection');
    await modal.collection.picker.create(SUMMER);
    await collection.locators.buttons.add.click();
    await items.choice(RHINE).check();
    await items.locators.planned.click();
    await items.choice('Stelvio Pass').check();
    await items.choice('Furka Pass').check();
    await items.locators.close.click();
    await expect(collection.locators.progress).toHaveText('1 of 3 ridden');
    await collection.do.dragTour({ from: 2, to: 0 });
    await expect(collection.locators.tours).toHaveText([/Stelvio/, /Rhine/, /Furka/]);
    await expect
      .poll(async () => (await devUserCollections())[0])
      .toMatchObject({ order: 'own', itemOrder: [stelvioId, rhineId, furkaId] });
    await collection.locators.buttons.close.click();

    await main.do.openUpload();
    // A little beside the plan, as a recording is.
    const ride = { name: '', time: '2026-07-01T08:00:00Z', points: lineAt(46.502) };
    await upload.do.pickFile({
      name: 'over-the-pass.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from(gpx(ride)),
    });
    await upload.do.submit();
    await expect(ridden.question()).toContainText('Stelvio Pass');
    await ridden.question.do.yes();

    await expect.poll(async () => (await devUserCollections())[0].planIds).toEqual([furkaId]);
    const [stored] = await devUserCollections();
    const [rideId] = stored.tourIds.filter((id) => id !== rhineId);
    expect((await devUserTours()).map(({ id }) => id).sort()).toEqual([rideId, rhineId].sort());
    expect(stored).toMatchObject({ order: 'own', itemOrder: [rideId, rhineId, furkaId] });

    await page.reload();
    await collections.do.open(SUMMER);
    await expect(collection.locators.tours).toHaveText([/over-the-pass/, /Rhine/, /Furka/]);
    await expect(map()).toHaveAttribute('data-lines', /[23]/);
    // It can be ridden again.
    await places.do.showTours();
    await tabs.do.showPlanned();
    await expect(plans.row('Stelvio Pass')).toBeVisible();
  },
);

fullstackTest.describe('what does not go smoothly', () => {
  // The lost and the refused save are expected, and the browser logs both as console errors.
  fullstackTest.use({
    allowedConsoleErrors: { matching: [/status of (409|503) .*\/api\/v1\/collections\//] },
  });

  fullstackTest('a save whose answer got lost is stored once', async ({ on, page, seed }) => {
    const tourIds = [await seed.tour(RIDES[0]), await seed.tour(RIDES[1])];
    await seed.collection({ name: SUMMER, tourIds });
    const { collection, collections } = on(page);
    // The first save is stored, but its answer gets lost.
    let isLost = false;
    await page.route('**/api/v1/collections/*', async (route) => {
      if (isLost || route.request().method() !== 'PUT') return route.fallback();
      isLost = true;
      await route.fetch();
      return route.fulfill({ status: 503, body: '{}' });
    });
    await page.goto('/');
    await collections.do.open(SUMMER);
    await collection.do.openTourMenu(RHINE);

    await collection.locators.tourMenu.remove.click();

    await expect(collection.locators.saveStatus).toBeHidden(AFTER_UNDO_WINDOW);
    await expect.poll(devUserCollections).toMatchObject([{ tourIds: [tourIds[1]], revision: 2 }]);
  });

  fullstackTest('changes of two devices are both kept', async ({ on, page, request, seed }) => {
    const tourIds = [await seed.tour(RIDES[0]), await seed.tour(RIDES[1])];
    await seed.collection({ name: SUMMER, tourIds });
    const { collection, collections } = on(page);
    await page.goto('/');
    await collections.do.open(SUMMER);
    await expect(collection.locators.tours).toHaveCount(2);
    await renameOnAnotherDevice(request, 'Two days in June');

    await collection.do.openTourMenu(RHINE);
    await collection.locators.tourMenu.remove.click();

    await expect(collection.locators.title).toHaveText('Two days in June');
    await expect(collection.locators.saveStatus).toContainText(english['collection.alsoChanged']);
    await expect
      .poll(devUserCollections)
      .toMatchObject([{ name: 'Two days in June', tourIds: [tourIds[1]] }]);
  });
});

fullstackTest(
  'a deleted tour leaves its collection, a deleted collection keeps its tours',
  async ({ on, page, seed }) => {
    const tourIds = [await seed.tour(RIDES[0]), await seed.tour(RIDES[1])];
    await seed.collection({ name: SUMMER, tourIds });
    const { collection, collections, detail, list } = on(page);
    await page.goto('/');
    await list.row(RHINE).do.click();
    await detail.do.deleteTour();
    await expect.poll(async () => (await devUserTours()).length, AFTER_UNDO_WINDOW).toBe(1);
    await page.reload();
    await collections.do.open(SUMMER);
    await expect(collection.locators.tours).toHaveText([/1.*Vosges crest/]);

    await collection.do.delete();

    await expect(collections.row(SUMMER)).toBeHidden();
    expect(await storedNames()).toEqual([SUMMER]);
    await expect.poll(storedNames, AFTER_UNDO_WINDOW).toEqual([]);
    expect((await devUserTours()).map(({ name }) => name)).toEqual([VOSGES]);
  },
);
