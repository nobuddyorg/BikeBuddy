'use strict';

// Two riders, each with a tour, a photo, a plan, a collection and a trip with a route: neither reaches, changes or sees the other's.

const { randomUUID } = require('node:crypto');
const { connectHarness } = require('./harness');
const {
  TOUR_SCOPED_ENDPOINTS,
  PLAN_SCOPED_ENDPOINTS,
  COLLECTION_SCOPED_ENDPOINTS,
  named,
} = require('./endpoints');
const {
  blobNameOf,
  collectionUrlsOf,
  coverUrlsOf,
  exportUrlsOf,
  mapUrlsOf,
  ownerView,
  signedUrlsOf,
  statusOf,
} = require('./views');
const { SAMPLE_TRIP } = require('./api');
const { geotaggedJpeg } = require('../fixtures/jpegs');

const OWNED_ENDPOINTS = [
  ...TOUR_SCOPED_ENDPOINTS,
  ...PLAN_SCOPED_ENDPOINTS,
  ...COLLECTION_SCOPED_ENDPOINTS,
];

let alice;
let bob;
let jpeg;

async function seed(user) {
  const tourId = await user.api.createTour({ name: `Isolation ${randomUUID()}` });
  const image = await user.api.addPhoto({ tourId, jpeg });
  const plan = await user.api.createPlan();
  const collection = await user.api.createCollection({
    tourIds: [tourId],
    cover: { tourId, imageId: image.id },
  });
  const trip = await user.api.createTrip();
  await user.api.createRoute(trip.id, { dayId: SAMPLE_TRIP.days[0].id });
  return {
    tourId,
    imageId: image.id,
    jpeg,
    planId: plan.id,
    planVersion: plan.updatedAt,
    collectionId: collection.id,
    collectionRevision: collection.revision,
    tripId: trip.id,
  };
}

beforeAll(async () => {
  const harness = await connectHarness();
  alice = harness.newUser();
  bob = harness.newUser();
  jpeg = await geotaggedJpeg();
  alice.target = await seed(alice);
  bob.target = await seed(bob);
  alice.before = await ownerView(alice.api, alice.target);
  bob.before = await ownerView(bob.api, bob.target);
}, 60_000);

afterAll(async () => {
  await Promise.all([alice?.api.deleteAccount(), bob?.api.deleteAccount()]);
});

const idsOf = (documents) => documents.map(({ id }) => id);

describe("another rider's tour, plan or collection, by its known id", () => {
  test.each(named(OWNED_ENDPOINTS))(
    '%s answers 404, exactly as for an id that does not exist',
    async (_name, endpoint) => {
      const nowhere = {
        ...alice.target,
        tourId: randomUUID(),
        imageId: randomUUID(),
        planId: randomUUID(),
        collectionId: randomUUID(),
        tripId: randomUUID(),
      };

      const foreign = await endpoint.send(bob.api, alice.target);
      const missing = await endpoint.send(bob.api, nowhere);

      expect(foreign.status).toBe(404);
      expect({ status: foreign.status, body: await foreign.json() }).toEqual({
        status: missing.status,
        body: await missing.json(),
      });
      // Still there, and untouched: a 404 for something deleted would prove nothing.
      expect(await ownerView(alice.api, alice.target)).toEqual(alice.before);
    },
  );

  test("DELETE of alice's photo through bob's own tour answers 404 and deletes nothing", async () => {
    const response = await bob.api.request(
      `/tours/${bob.target.tourId}/images/${alice.target.imageId}`,
      { method: 'DELETE' },
    );

    expect(response.status).toBe(404);
    expect(await ownerView(alice.api, alice.target)).toEqual(alice.before);
    expect(await ownerView(bob.api, bob.target)).toEqual(bob.before);
  });

  test.each(named(OWNED_ENDPOINTS))(
    '%s answers 400 for a malformed id, before any read',
    async (_name, endpoint) => {
      const malformed = {
        ...bob.target,
        tourId: 'not-a-uuid',
        imageId: 'not-a-uuid',
        planId: 'not-a-uuid',
        collectionId: 'not-a-uuid',
        tripId: 'not-a-uuid',
      };
      const response = await endpoint.send(bob.api, malformed);

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'errors.invalidId' });
    },
  );
});

describe('what each rider can see', () => {
  test.each([
    ['alice', () => [alice, bob]],
    ['bob', () => [bob, alice]],
  ])(
    "%s's lists, map and export hold only their own tour, plan and collection",
    async (_name, riders) => {
      const [self, other] = riders();
      const [tours, plans, list, map, exported] = await Promise.all([
        self.api.readJson('/tours'),
        self.api.readJson('/plans'),
        self.api.readJson('/collections'),
        self.api.readJson('/map'),
        self.api.readJson('/me/export'),
      ]);

      expect(idsOf(tours)).toEqual([self.target.tourId]);
      expect(idsOf(plans)).toEqual([self.target.planId]);
      expect(idsOf(list.collections)).toEqual([self.target.tripId, self.target.collectionId]);
      expect(idsOf(map)).toEqual([self.target.tourId]);
      expect(idsOf(exported.tours)).toEqual([self.target.tourId]);
      expect(idsOf(exported.plans)).toEqual([self.target.planId]);
      expect(idsOf(exported.collections).sort()).toEqual(
        [self.target.collectionId, self.target.tripId].sort(),
      );
      expect(exported.collectionRoutes).toHaveLength(1);
      expect(exported.collectionRoutes[0].collectionId).toBe(self.target.tripId);
      expect(exported.user.id).toBe(self.userId);
      const everything = JSON.stringify({ tours, plans, list, map, exported });
      const { tourId, imageId, planId, collectionId, tripId } = other.target;
      for (const foreignId of [other.userId, tourId, imageId, planId, collectionId, tripId]) {
        expect(everything).not.toContain(foreignId);
      }
    },
  );

  test.each([
    ['alice', () => alice],
    ['bob', () => bob],
  ])('every signed URL %s is handed names a blob under their own prefix', async (_name, rider) => {
    const self = rider();
    const [detail, map, collection, list, exported] = await Promise.all([
      self.api.readJson(`/tours/${self.target.tourId}`),
      self.api.readJson('/map'),
      self.api.readJson(`/collections/${self.target.collectionId}`),
      self.api.readJson('/collections'),
      self.api.readJson('/me/export'),
    ]);
    const uploaded = await self.api.addPhoto({ tourId: self.target.tourId, jpeg });
    try {
      const urls = [
        ...signedUrlsOf(detail),
        ...mapUrlsOf(map),
        ...collectionUrlsOf(collection),
        ...coverUrlsOf(list),
        ...exportUrlsOf(exported),
        uploaded.url,
        uploaded.thumbUrl,
      ];

      expect(urls).toHaveLength(14);
      for (const url of urls) expect(blobNameOf(url).split('/')[0]).toBe(self.userId);
    } finally {
      const removed = await self.api.request(`/tours/${self.target.tourId}/images/${uploaded.id}`, {
        method: 'DELETE',
      });
      expect(removed.status).toBe(204);
    }
  });

  test("alice's tour in bob's own collection is neither shown nor signed", async () => {
    const { tourId, imageId } = alice.target;
    const picture = { tourId, imageId };
    const { id } = await bob.api.createCollection({
      tourIds: [tourId, bob.target.tourId],
      highlights: [picture],
      cover: picture,
      texts: [{ tourId, title: 'Not his', text: '', quote: '' }],
    });
    try {
      const [detail, list] = await Promise.all([
        bob.api.readJson(`/collections/${id}`),
        bob.api.readJson('/collections'),
      ]);

      expect(detail.collection).toMatchObject({
        tourIds: [bob.target.tourId],
        highlights: [],
        texts: [],
      });
      expect(idsOf(detail.tours)).toEqual([bob.target.tourId]);
      for (const foreignId of [alice.userId, tourId, imageId]) {
        expect(JSON.stringify(detail)).not.toContain(foreignId);
      }
      // The list falls back to a photo of his own, too.
      const { coverUrl } = list.collections.find((row) => row.id === id);
      const { userId, target } = bob;
      expect(blobNameOf(coverUrl)).toBe(`${userId}/${target.tourId}/${target.imageId}_thumb.jpg`);
      expect(await statusOf(coverUrl)).toBe(200);
    } finally {
      const removed = await bob.api.request(`/collections/${id}`, { method: 'DELETE' });
      expect(removed.status).toBe(204);
    }
  });

  // Both trips ask for the same way, so the two routes have the same fingerprint.
  test("bob's way home is his own, though alice's trip has the same one", async () => {
    const { routeId } = await alice.api.createRoute(alice.target.tripId, {
      dayId: SAMPLE_TRIP.days[1].id,
    });
    const before = await ownerView(alice.api, alice.target);

    const own = await bob.api.createRoute(bob.target.tripId, { dayId: SAMPLE_TRIP.days[1].id });
    await bob.api.request(`/collections/${bob.target.tripId}`, { method: 'DELETE' });

    expect(own.routeId).toBe(routeId);
    expect((await bob.api.readJson('/me/export')).collectionRoutes).toEqual([]);
    expect(await ownerView(alice.api, alice.target)).toEqual(before);
  });

  test("bob renaming himself leaves alice's profile as it was", async () => {
    const renamed = await bob.api.sendJson('/me', {
      method: 'PATCH',
      body: { name: `Bob ${randomUUID()}` },
    });

    expect(renamed.status).toBe(200);
    expect((await alice.api.readJson('/me')).name).toBe(alice.before.profile.name);
  });
});
