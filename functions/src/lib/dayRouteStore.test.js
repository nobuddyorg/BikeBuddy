'use strict';

const {
  MAX_ROUTES_PER_USER,
  deleteRoutesOfTrip,
  readRouteSummaries,
  tripRouteStore,
} = require('./dayRouteStore');
const { newDayRouteDocument } = require('./dayRoute');
const { dayRoutesOf } = require('./routeFingerprint');
const {
  fakeCollectionsContainer,
  fakeCollectionRoutesContainer,
  cosmosError,
} = require('../../test/fakes/cosmosContainer');
const { fixedClock, NOW } = require('../../test/fakes/collaborators');
const { collectionDocument } = require('../../test/fixtures/collections');
const { DAY_ROUTE, TRIP_BODY, TRIP_ID, tripDocument } = require('../../test/fixtures/trips');

const OTHER_TRIP_ID = '22222222-0000-4000-8000-000000000002';
const HOUR_MS = 60 * 60 * 1000;
const ROUTE_IDS = dayRoutesOf(TRIP_BODY).map(({ routeId }) => routeId);

const routeOf = (
  fingerprint,
  { ageMs = 2 * HOUR_MS, userId = 'u1', collectionId = TRIP_ID } = {},
) =>
  newDayRouteDocument({
    userId,
    collectionId,
    fingerprint,
    route: DAY_ROUTE,
    createdAt: new Date(NOW.getTime() - ageMs),
  });
const unused = (count, options) =>
  Array.from({ length: count }, (_, index) => routeOf(`unused-${index}`, options));

function setUp({ trips = [tripDocument()], routes = [] } = {}) {
  const collections = fakeCollectionsContainer(trips);
  const container = fakeCollectionRoutesContainer(routes);
  const store = tripRouteStore({
    userId: 'u1',
    collectionId: TRIP_ID,
    collectionsContainer: () => collections,
    collectionRoutesContainer: () => container,
    now: fixedClock,
  });
  const idsLeft = () => container.all().map(({ id }) => id);
  return { collections, container, store, idsLeft };
}

describe('reading the routes of a trip', () => {
  it('asks for those of its days alone, in one query and without their points', async () => {
    const { container } = setUp({
      routes: [
        routeOf(ROUTE_IDS[0]),
        routeOf(ROUTE_IDS[1], { collectionId: OTHER_TRIP_ID }),
        routeOf(ROUTE_IDS[1], { userId: 'u2' }),
        routeOf('unused'),
      ],
    });

    const summaries = await readRouteSummaries(container, {
      userId: 'u1',
      collectionId: TRIP_ID,
      routeIds: ROUTE_IDS,
    });

    const { points, ...figures } = DAY_ROUTE;
    expect(points).toHaveLength(5);
    expect(summaries).toEqual([{ fingerprint: ROUTE_IDS[0], ...figures }]);
    expect(container.calls).toHaveLength(1);
    expect(container.calls[0].options.partitionKey).toBe('u1');
  });
});

describe('deleting the routes of a trip', () => {
  const TRIP = { userId: 'u1', collectionId: TRIP_ID };

  it("leaves those of other trips and other riders' ones", async () => {
    const others = [routeOf('a', { collectionId: OTHER_TRIP_ID }), routeOf('a', { userId: 'u2' })];
    const { container } = setUp({ routes: [routeOf('a'), routeOf('b'), ...others] });

    await deleteRoutesOfTrip(container, TRIP);

    expect(container.all()).toMatchObject(others);
  });

  it('says so when one is left, and tries the others', async () => {
    const { container, idsLeft } = setUp({ routes: [routeOf('a'), routeOf('b')] });
    container.failOn('delete', { error: cosmosError(503, 'cosmos down') });

    await expect(deleteRoutesOfTrip(container, TRIP)).rejects.toThrow(
      'Some routes of the trip were not deleted',
    );
    expect(idsLeft()).toHaveLength(1);
  });
});

describe('the store of the routes of a trip', () => {
  it('reads a route of this trip and finds the same one in another trip', async () => {
    const elsewhere = routeOf('b', { collectionId: OTHER_TRIP_ID });
    const { container, store } = setUp({
      routes: [routeOf('a'), elsewhere, routeOf('c', { userId: 'u2' })],
    });

    expect(await store.read('a')).toMatchObject({ id: `${TRIP_ID}_a` });
    expect(await store.read('b')).toBeUndefined();
    expect(await store.findSame('b')).toMatchObject({ id: elsewhere.id });
    expect(await store.findSame('c')).toBeUndefined();
    expect(container.calls.at(-1).spec.query).toMatch(/^SELECT TOP 1 /);
  });

  it('stores a route for its trip', async () => {
    const { container, store } = setUp();

    const stored = await store.store({ fingerprint: 'a', route: DAY_ROUTE });

    expect(stored).toMatchObject(routeOf('a', { ageMs: 0 }));
    expect(container.all()).toMatchObject([stored]);
  });

  it('answers what another request stored first', async () => {
    const first = routeOf('a');
    const { container, store } = setUp({ routes: [first] });

    const stored = await store.store({ fingerprint: 'a', route: { ...DAY_ROUTE, distanceKm: 1 } });

    expect(stored).toMatchObject(first);
    expect(container.all()).toHaveLength(1);
  });

  it('answers its own when that one is deleted again just then', async () => {
    const { container, store } = setUp({ routes: [routeOf('a')] });
    container.beforeNext('read', () => container.item(`${TRIP_ID}_a`, 'u1').delete());

    const stored = await store.store({ fingerprint: 'a', route: DAY_ROUTE });

    expect(stored).toEqual(routeOf('a', { ageMs: 0 }));
  });

  it('keeps no route of a trip that was deleted meanwhile', async () => {
    const { container, store } = setUp({ trips: [tripDocument({ userId: 'u2' })] });

    expect(await store.store({ fingerprint: 'a', route: DAY_ROUTE })).toBeUndefined();
    expect(container.all()).toEqual([]);
  });

  it('keeps an account from having more than 300', () => {
    expect(MAX_ROUTES_PER_USER).toBe(300);
  });

  it('is full with 300, which it only counts', async () => {
    const { collections, container, store } = setUp({ routes: unused(299) });

    expect(await store.isFull()).toBe(false);
    expect(await setUp({ routes: unused(300) }).store.isFull()).toBe(true);
    expect(container.all()).toHaveLength(299);
    expect(container.calls).toHaveLength(1);
    expect(collections.calls).toEqual([]);
  });

  it('takes a route back that is the 301st, and no other', async () => {
    const mine = routeOf('mine', { ageMs: 0 });
    const over = setUp({ routes: [mine, ...unused(300)] });
    const within = setUp({ routes: [mine, ...unused(299)] });

    expect(await over.store.takeBackOverLimit('mine')).toBe(true);
    expect(await within.store.takeBackOverLimit('mine')).toBe(false);
    expect(over.idsLeft()).toEqual(unused(300).map(({ id }) => id));
    expect(within.idsLeft()).toHaveLength(300);
  });

  it('makes room by deleting what no trip names any more, but for the last hour', async () => {
    const inUse = ROUTE_IDS.map((id) => routeOf(id));
    const fresh = [
      routeOf('fresh', { ageMs: HOUR_MS - 1 }),
      routeOf('an hour old', { ageMs: HOUR_MS }),
    ];
    const foreign = routeOf('unused', { userId: 'u2' });
    const { idsLeft, store } = setUp({
      trips: [tripDocument(), collectionDocument()],
      routes: [...inUse, ...fresh, foreign, ...unused(293)],
    });

    expect(await store.makeRoom()).toBe(true);
    expect(idsLeft()).toEqual([...inUse, ...fresh, foreign].map(({ id }) => id));
  });

  it("goes by every trip of the rider, and by each trip's own routes", async () => {
    const other = tripDocument({ id: OTHER_TRIP_ID });
    const inUse = [routeOf(ROUTE_IDS[0]), routeOf(ROUTE_IDS[0], { collectionId: OTHER_TRIP_ID })];
    const { idsLeft, store } = setUp({
      trips: [tripDocument(), other],
      routes: [...inUse, ...unused(298)],
    });

    await store.makeRoom();

    expect(idsLeft()).toEqual(inUse.map(({ id }) => id));
  });

  it('has none while all are in use or new, and one once one of them is not', async () => {
    const fresh = (count) => unused(count, { ageMs: 0 });

    expect(await setUp({ routes: fresh(300) }).store.makeRoom()).toBe(false);
    expect(await setUp({ routes: [routeOf('old'), ...fresh(300)] }).store.makeRoom()).toBe(false);
    expect(await setUp({ routes: [routeOf('old'), ...fresh(299)] }).store.makeRoom()).toBe(true);
  });
});
