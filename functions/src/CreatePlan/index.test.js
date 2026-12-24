'use strict';

const { createPlan } = require('./index');
const { MAX_PLANS_PER_USER } = require('../lib/plan');
const { createRateLimiter } = require('../lib/rateLimit');
const { fakePlansContainer, fakeUsersContainer } = require('../../test/fakes/cosmosContainer');
const {
  signedInAs,
  signedOut,
  fixedClock,
  idsInOrder,
  NOW,
} = require('../../test/fakes/collaborators');
const { jsonRequest } = require('../../test/fakes/jsonRequest');
const {
  PLAN_BODY,
  PLAN_WITHOUT_ROUTE,
  planDocument,
  planDocumentWithoutRoute,
} = require('../../test/fixtures/plans');

const CREATED = { id: 'p1', createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() };

function setUp({
  authenticate = signedInAs('u1'),
  documents = [],
  deletions = [],
  capacity = 10,
} = {}) {
  const plans = fakePlansContainer(documents);
  const rateLimiter = createRateLimiter({ capacity, refillIntervalMs: 36_000 });
  const run = (readBody = async () => PLAN_BODY) =>
    createPlan(jsonRequest(readBody), {
      authenticate,
      plansContainer: () => plans,
      deletionsContainer: () => fakeUsersContainer(deletions),
      rateLimiter,
      newId: idsInOrder('p1'),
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
      headers: { Location: '/api/v1/plans/p1' },
      jsonBody: {
        id: 'p1',
        name: 'Odenwald',
        updatedAt: NOW.toISOString(),
        distanceKm: 84.2,
        durationSeconds: 5400,
      },
    });
    expect(plans.stored('p1', 'u1')).toStrictEqual({
      ...planDocument(CREATED),
      _etag: expect.any(String),
      _ts: expect.any(Number),
    });
  });

  it('stores a plan no route was found for', async () => {
    const { plans, run } = setUp();

    expect((await run(async () => PLAN_WITHOUT_ROUTE)).status).toBe(201);

    expect(plans.stored('p1', 'u1')).toStrictEqual({
      ...planDocumentWithoutRoute(CREATED),
      _etag: expect.any(String),
      _ts: expect.any(Number),
    });
  });

  it('takes the owner and the id from the server, never from the body', async () => {
    const { plans, run } = setUp();

    await run(async () => ({ ...PLAN_BODY, id: 'chosen', userId: 'u2' }));

    expect(plans.all().map(({ id, userId }) => ({ id, userId }))).toEqual([
      { id: 'p1', userId: 'u1' },
    ]);
  });

  it.each([
    ['that is not JSON', async () => undefined],
    ['without a name', async () => ({ ...PLAN_BODY, name: '' })],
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
});
