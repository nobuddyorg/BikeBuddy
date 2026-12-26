'use strict';

const { updatePlan } = require('./index');
const { createRateLimiter } = require('../lib/rateLimit');
const { fakePlansContainer, cosmosError } = require('../../test/fakes/cosmosContainer');
const { signedInAs, signedOut, fixedClock, NOW } = require('../../test/fakes/collaborators');
const { jsonRequest } = require('../../test/fakes/jsonRequest');
const {
  PLAN_BODY,
  PLAN_WITHOUT_ROUTE,
  planDocument,
  planDocumentWithoutRoute,
} = require('../../test/fixtures/plans');

const PLAN = planDocument();
const FOREIGN_PLAN = planDocument({ id: '99999999-9999-4999-8999-999999999999', userId: 'u2' });
const CHANGE = { ...PLAN_BODY, name: 'Spessart', updatedAt: PLAN.updatedAt };
const CHANGE_WITHOUT_ROUTE = {
  ...PLAN_WITHOUT_ROUTE,
  name: 'Spessart',
  updatedAt: PLAN.updatedAt,
};
const COSMOS_FIELDS = { _etag: expect.any(String), _ts: expect.any(Number) };

function setUp({ authenticate = signedInAs('u1'), capacity = 10 } = {}) {
  const plans = fakePlansContainer([PLAN, FOREIGN_PLAN]);
  const rateLimiter = createRateLimiter({ capacity, refillIntervalMs: 36_000 });
  const run = ({ planId = PLAN.id, readBody = async () => CHANGE } = {}) =>
    updatePlan(jsonRequest(readBody, { params: { planId } }), {
      authenticate,
      plansContainer: () => plans,
      rateLimiter,
      now: fixedClock,
    });
  const written = () => plans.calls.filter(({ operation }) => operation === 'replace');
  return { plans, run, written };
}

describe('PUT /api/plans/{planId}', () => {
  it('replaces the plan and answers its summary with the new version', async () => {
    const { plans, run } = setUp();

    expect(await run()).toStrictEqual({
      status: 200,
      jsonBody: {
        id: PLAN.id,
        name: 'Spessart',
        updatedAt: NOW.toISOString(),
        places: ['Frankfurt'],
        distanceKm: 84.2,
        durationSeconds: 5400,
      },
    });
    expect(plans.stored(PLAN.id, 'u1')).toStrictEqual({
      ...planDocument({ name: 'Spessart', updatedAt: NOW.toISOString() }),
      ...COSMOS_FIELDS,
    });
  });

  it('removes the old route when the change has none', async () => {
    const { plans, run } = setUp();

    const response = await run({ readBody: async () => CHANGE_WITHOUT_ROUTE });

    expect(response.jsonBody).toStrictEqual({
      id: PLAN.id,
      name: 'Spessart',
      updatedAt: NOW.toISOString(),
      places: ['Frankfurt'],
    });
    expect(plans.stored(PLAN.id, 'u1')).toStrictEqual({
      ...planDocumentWithoutRoute({ name: 'Spessart', updatedAt: NOW.toISOString() }),
      ...COSMOS_FIELDS,
    });
  });

  it('keeps the owner, the id and the creation time whatever the body says', async () => {
    const { plans, run } = setUp();

    await run({
      readBody: async () => ({
        ...CHANGE,
        id: FOREIGN_PLAN.id,
        userId: 'u2',
        createdAt: '2020-01-01T00:00:00.000Z',
      }),
    });

    expect(plans.stored(PLAN.id, 'u1')).toMatchObject({
      name: 'Spessart',
      id: PLAN.id,
      userId: 'u1',
      createdAt: PLAN.createdAt,
    });
    expect(plans.stored(FOREIGN_PLAN.id, 'u2')).toMatchObject(FOREIGN_PLAN);
  });

  it('answers 409 when the plan was saved since it was opened, and writes nothing', async () => {
    const { run, written } = setUp();
    const stale = { ...CHANGE, updatedAt: '2026-01-01T10:00:00.000Z' };

    expect(await run({ readBody: async () => stale })).toEqual({
      status: 409,
      jsonBody: { error: 'errors.planChanged' },
    });
    expect(written()).toEqual([]);
  });

  it('answers 409 when another save lands between the read and the write', async () => {
    const { plans, run } = setUp();
    const otherSave = planDocument({ name: 'Saved elsewhere' });
    plans.beforeNext('replace', () => plans.seed(otherSave));

    expect(await run()).toEqual({ status: 409, jsonBody: { error: 'errors.planChanged' } });
    expect(plans.stored(PLAN.id, 'u1').name).toBe('Saved elsewhere');
  });

  it('answers 404 when the plan is deleted between the read and the write', async () => {
    const { plans, run } = setUp();
    plans.beforeNext('replace', () => plans.item(PLAN.id, 'u1').delete());

    expect(await run()).toEqual({ status: 404, jsonBody: { error: 'errors.planNotFound' } });
    expect(plans.stored(PLAN.id, 'u1')).toBeUndefined();
  });

  it('surfaces any other failure to write', async () => {
    const { plans, run } = setUp();
    plans.failOn('replace', { error: cosmosError(503, 'cosmos down') });

    await expect(run()).rejects.toThrow('cosmos down');
  });

  it.each([
    ['that is not JSON', async () => undefined],
    ['without the version it was opened at', async () => PLAN_BODY],
    ['with one stop', async () => ({ ...CHANGE, stops: CHANGE.stops.slice(1) })],
  ])('answers 400 for a body %s and writes nothing', async (_title, readBody) => {
    const { run, written } = setUp();

    expect(await run({ readBody })).toEqual({
      status: 400,
      jsonBody: { error: 'errors.planInvalid' },
    });
    expect(written()).toEqual([]);
  });

  it('answers 429 before reading the body once the caller has saved too often', async () => {
    const { run } = setUp({ capacity: 1 });
    await run();
    const readBody = vi.fn();

    expect(await run({ readBody })).toEqual({
      status: 429,
      headers: { 'Retry-After': '36' },
      jsonBody: { error: 'errors.rateLimited' },
    });
    expect(readBody).not.toHaveBeenCalled();
  });

  it("answers 404 for another rider's plan and leaves it as it was", async () => {
    const { plans, run, written } = setUp();

    expect((await run({ planId: FOREIGN_PLAN.id })).status).toBe(404);
    expect(written()).toEqual([]);
    expect(plans.stored(FOREIGN_PLAN.id, 'u2')).toMatchObject(FOREIGN_PLAN);
  });

  it('returns 401 without reading anything when the caller is not signed in', async () => {
    const { plans, run } = setUp({ authenticate: signedOut });

    expect((await run()).status).toBe(401);
    expect(plans.calls).toEqual([]);
  });
});
