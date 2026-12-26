'use strict';

const { createPlan } = require('./index');
const { MAX_PLANS_PER_USER } = require('../lib/plan');
const { createRateLimiter } = require('../lib/rateLimit');
const { fakePlansContainer } = require('../../test/fakes/cosmosContainer');
const { riderStores, fullHouse, RIDERS_FULL } = require('../../test/fakes/riderStores');
const { signedInAs, signedOut, fixedClock, NOW } = require('../../test/fakes/collaborators');
const { jsonRequest } = require('../../test/fakes/jsonRequest');
const {
  PLAN_BODY,
  PLAN_WITHOUT_ROUTE,
  planDocument,
  planDocumentWithoutRoute,
} = require('../../test/fixtures/plans');

const PLAN_ID = '22222222-2222-4222-8222-222222222222';
const NEW_PLAN = { ...PLAN_BODY, id: PLAN_ID };
const CREATED = { id: PLAN_ID, createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() };

function setUp({
  authenticate = signedInAs('u1'),
  documents = [],
  users,
  deletions = [],
  capacity = 10,
} = {}) {
  const plans = fakePlansContainer(documents);
  const { collaborators } = riderStores({ users, queued: deletions });
  const rateLimiter = createRateLimiter({ capacity, refillIntervalMs: 36_000 });
  const run = (readBody = async () => NEW_PLAN) =>
    createPlan(jsonRequest(readBody), {
      ...collaborators,
      authenticate,
      plansContainer: () => plans,
      rateLimiter,
      now: fixedClock,
    });
  return { plans, run };
}
const plansOf = (userId, count) =>
  Array.from({ length: count }, (_, index) => planDocument({ id: `${userId}-${index}`, userId }));

describe('POST /api/plans', () => {
  it('stores the plan for the caller and answers 201 with its summary', async () => {
    const { plans, run } = setUp();

    const response = await run();

    expect(response).toStrictEqual({
      status: 201,
      headers: { Location: `/api/v1/plans/${PLAN_ID}` },
      jsonBody: {
        id: PLAN_ID,
        name: 'Odenwald',
        updatedAt: NOW.toISOString(),
        places: ['Frankfurt'],
        distanceKm: 84.2,
        durationSeconds: 5400,
      },
    });
    expect(plans.stored(PLAN_ID, 'u1')).toStrictEqual({
      ...planDocument(CREATED),
      _etag: expect.any(String),
      _ts: expect.any(Number),
    });
  });

  it('stores a plan no route was found for', async () => {
    const { plans, run } = setUp();

    expect((await run(async () => ({ ...PLAN_WITHOUT_ROUTE, id: PLAN_ID }))).status).toBe(201);

    expect(plans.stored(PLAN_ID, 'u1')).toStrictEqual({
      ...planDocumentWithoutRoute(CREATED),
      _etag: expect.any(String),
      _ts: expect.any(Number),
    });
  });

  it('takes the owner from the token, never from the body', async () => {
    const { plans, run } = setUp();

    await run(async () => ({ ...NEW_PLAN, userId: 'u2' }));

    expect(plans.all().map(({ id, userId }) => ({ id, userId }))).toEqual([
      { id: PLAN_ID, userId: 'u1' },
    ]);
  });

  it('answers 409 to a plan it has already stored, and leaves that as it is', async () => {
    const { plans, run } = setUp();
    await run();

    const again = await run(async () => ({ ...NEW_PLAN, name: 'Sent again' }));

    expect(again).toEqual({ status: 409, jsonBody: { error: 'errors.planChanged' } });
    expect(plans.all()).toHaveLength(1);
    expect(plans.stored(PLAN_ID, 'u1').name).toBe('Odenwald');
  });

  it("never meets another rider's plan of the same id", async () => {
    const theirs = planDocument({ id: PLAN_ID, userId: 'u2', name: 'Theirs' });
    const { plans, run } = setUp({ documents: [theirs] });

    expect((await run()).status).toBe(201);

    expect(plans.stored(PLAN_ID, 'u2').name).toBe('Theirs');
    expect(plans.stored(PLAN_ID, 'u1').name).toBe('Odenwald');
  });

  it('surfaces any other failure of the store', async () => {
    const { plans, run } = setUp();
    const outage = Object.assign(new Error('unavailable'), { code: 503 });
    plans.failOn('create', { error: outage });

    await expect(run()).rejects.toBe(outage);
  });

  it('says that the hundredth plan is stored already, not that there is no room', async () => {
    const { run } = setUp({
      documents: [...plansOf('u1', MAX_PLANS_PER_USER - 1), planDocument({ id: PLAN_ID })],
    });

    expect((await run()).status).toBe(409);
  });

  it.each([
    ['that is not JSON', async () => undefined],
    ['without a name', async () => ({ ...NEW_PLAN, name: '' })],
    ['without an id', async () => PLAN_BODY],
    ['with an id that is no UUID', async () => ({ ...NEW_PLAN, id: 'chosen' })],
  ])('answers 400 for a body %s and stores nothing', async (_title, readBody) => {
    const { plans, run } = setUp();

    expect(await run(readBody)).toEqual({
      status: 400,
      jsonBody: { error: 'errors.planInvalid' },
    });
    expect(plans.calls).toEqual([]);
  });

  it('stores the hundredth plan and refuses the next', async () => {
    const roomForOne = setUp({ documents: plansOf('u1', MAX_PLANS_PER_USER - 1) });
    const full = setUp({ documents: plansOf('u1', MAX_PLANS_PER_USER) });

    expect(MAX_PLANS_PER_USER).toBe(100);
    expect((await roomForOne.run()).status).toBe(201);
    expect(await full.run()).toEqual({ status: 400, jsonBody: { error: 'errors.planLimit' } });
    expect(full.plans.all()).toHaveLength(MAX_PLANS_PER_USER);
  });

  it("does not count another rider's plans", async () => {
    const { run } = setUp({ documents: plansOf('u2', MAX_PLANS_PER_USER) });

    expect((await run()).status).toBe(201);
  });

  it('answers 429 before reading the body once the caller has saved too often', async () => {
    const { plans, run } = setUp({ capacity: 1 });
    await run();
    const readBody = vi.fn();

    const response = await run(readBody);

    expect(response).toEqual({
      status: 429,
      headers: { 'Retry-After': '36' },
      jsonBody: { error: 'errors.rateLimited' },
    });
    expect(readBody).not.toHaveBeenCalled();
    expect(plans.all()).toHaveLength(1);
  });

  it('answers 410 while the deletion of the account is queued', async () => {
    const { plans, run } = setUp({
      authenticate: signedInAs('u1', { userOid: 'oid-1' }),
      deletions: [{ id: 'oid-1', userId: 'u1' }],
    });

    expect(await run()).toEqual({ status: 410, jsonBody: { error: 'errors.accountDeleted' } });
    expect(plans.calls).toEqual([]);
  });

  it('returns 401 without storing anything when the caller is not signed in', async () => {
    const { plans, run } = setUp({ authenticate: signedOut });

    expect((await run()).status).toBe(401);
    expect(plans.calls).toEqual([]);
  });

  it('answers 403 to a new rider while every place is taken, storing nothing', async () => {
    const { plans, run } = setUp({ users: fullHouse() });

    expect(await run()).toEqual(RIDERS_FULL);
    expect(plans.calls).toEqual([]);
  });
});
