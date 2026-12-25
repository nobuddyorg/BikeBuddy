'use strict';

const { getRiders } = require('./index');
const { cosmosError } = require('../../test/fakes/cosmosContainer');
const { MEBIBYTE, limitsItem, riderStores } = require('../../test/fakes/riderStores');
const { signedInAs, signedOut, fixedClock, NOW } = require('../../test/fakes/collaborators');

const JOINED = '2026-01-01T00:00:00.000Z';
const ADMIN = { id: 'boss', name: 'Ada', role: 'admin', createdAt: JOINED };
const GRACE = { id: 'u2', name: 'Grace', email: 'grace@example.com', createdAt: JOINED };
const TOURS = [
  {
    id: 'secret-tour',
    userId: 'u2',
    name: 'Secret ride',
    createdAt: '2025-05-05T05:05:05.000Z',
    gpxBytes: 1000,
    images: [{ id: 'secret-photo', blobName: 'u2/x.jpg', lat: 48.1, lon: 11.5, bytes: 234 }],
  },
  { id: 'old-tour', userId: 'u2', gpxBytes: 1 },
];

function setUp({
  authenticate = signedInAs('boss'),
  limits = [limitsItem({ riderIds: ['boss', 'u2'] })],
  others = [GRACE],
} = {}) {
  const { users, tours, collaborators } = riderStores({
    users: [ADMIN, ...others, ...limits],
    tours: TOURS,
  });
  const run = () => getRiders({}, { ...collaborators, authenticate, now: fixedClock });
  return { users, tours, run };
}

describe('GET /api/v1/admin/riders', () => {
  it('answers the limits and, of each rider, name, joining date, space and switch', async () => {
    const response = await setUp().run();

    expect(response).toStrictEqual({
      status: 200,
      jsonBody: {
        limits: {
          riderLimit: 20,
          spaceLimitBytes: 250 * MEBIBYTE,
          paused: false,
          revision: expect.any(String),
        },
        riders: [
          {
            id: 'boss',
            name: 'Ada',
            joinedAt: JOINED,
            usedBytes: 0,
            moreSpace: false,
            isAdmin: true,
          },
          {
            id: 'u2',
            name: 'Grace',
            joinedAt: JOINED,
            usedBytes: 1235,
            moreSpace: false,
            isAdmin: false,
          },
        ],
      },
    });
  });

  // The operator's own wish: of other people's rides and photos only the size leaves the database.
  it('asks for sizes alone, in the partition of one rider at a time', async () => {
    const { tours, run } = setUp();

    await run();

    expect(tours.calls.map(({ operation, options }) => [operation, options.partitionKey])).toEqual([
      ['query', 'boss'],
      ['query', 'u2'],
    ]);
    for (const { spec } of tours.calls) {
      expect(spec.query.match(/\b[ci]\.\w+/g)).toEqual([
        'c.gpxBytes',
        'i.bytes',
        'c.images',
        'c.userId',
      ]);
    }
  });

  it('repairs the list, and shows a sign-up still without a document', async () => {
    const pending = { id: 'pending', joinedAt: NOW.toISOString(), moreSpace: false };
    const gone = { ...pending, id: 'gone', joinedAt: JOINED };
    const { users, run } = setUp({ limits: [limitsItem({ riders: [pending, gone] })] });

    const { riders } = (await run()).jsonBody;

    expect(riders.map(({ id }) => id)).toEqual(['pending', 'boss', 'u2']);
    expect(riders[0]).toMatchObject({ name: null, usedBytes: 0, isAdmin: false });
    const { id } = limitsItem();
    expect(users.stored(id, id).riders).toHaveLength(3);
  });

  it('works before there are any limits', async () => {
    const { jsonBody } = await setUp({ limits: [] }).run();

    expect(jsonBody.riders.map(({ id }) => id)).toEqual(['boss', 'u2']);
    expect(jsonBody.limits.riderLimit).toBe(20);
  });

  it('reads the space of at most five riders at once', async () => {
    const others = Array.from({ length: 12 }, (_, index) => ({ id: `r${index}` }));
    const { tours, run } = setUp({ others });
    const load = { inFlight: 0, peak: 0 };
    for (let index = 0; index < 13; index += 1) {
      tours.beforeNext('query', async () => {
        load.inFlight += 1;
        load.peak = Math.max(load.peak, load.inFlight);
        await new Promise((resolve) => setTimeout(resolve, 1));
        load.inFlight -= 1;
      });
    }

    expect((await run()).jsonBody.riders).toHaveLength(13);
    expect(load.peak).toBe(5);
  });

  it('fails where the space of a rider cannot be read, rather than show none', async () => {
    const { tours, run } = setUp();
    tours.failOn('query', { error: cosmosError(503, 'Service unavailable') });

    await expect(run()).rejects.toThrow('The space of some riders was not read');
  });

  it.each([
    ['403 to any other rider', signedInAs('u2'), 403, 'errors.notAdmin'],
    ['401 without a caller', signedOut, 401, 'errors.unauthorized'],
  ])('answers %s, listing nobody', async (_label, authenticate, status, key) => {
    const { users, tours, run } = setUp({ authenticate });

    expect(await run()).toEqual({ status, jsonBody: { error: key } });
    expect(users.calls.filter(({ operation }) => operation !== 'read')).toEqual([]);
    expect(tours.calls).toEqual([]);
  });
});
