'use strict';

const { getPlans } = require('./index');
const { MAX_ITEMS_PER_REQUEST } = require('../lib/db');
const { fakePlansContainer } = require('../../test/fakes/cosmosContainer');
const { signedInAs, signedOut } = require('../../test/fakes/collaborators');
const { planDocument, planDocumentWithoutRoute } = require('../../test/fixtures/plans');

const OLDER = planDocument({ id: 'p1', updatedAt: '2026-01-01T00:00:00.000Z' });
const NEWER = planDocumentWithoutRoute({
  id: 'p2',
  name: 'Spessart',
  updatedAt: '2026-02-01T00:00:00.000Z',
});
const FOREIGN = planDocument({ id: 'p9', userId: 'u2' });

function setUp({ authenticate = signedInAs('u1'), documents = [OLDER, NEWER, FOREIGN] } = {}) {
  const plans = fakePlansContainer(documents);
  return { plans, run: () => getPlans({}, { authenticate, plansContainer: () => plans }) };
}

describe('GET /api/plans', () => {
  it("lists the caller's plans, the last saved first, with a distance where a route was found", async () => {
    const { run } = setUp();

    expect(await run()).toStrictEqual({
      status: 200,
      jsonBody: [
        {
          id: 'p2',
          name: 'Spessart',
          updatedAt: '2026-02-01T00:00:00.000Z',
          places: ['Frankfurt'],
        },
        {
          id: 'p1',
          name: 'Odenwald',
          updatedAt: '2026-01-01T00:00:00.000Z',
          places: ['Frankfurt'],
          distanceKm: 84.2,
          durationSeconds: 5400,
        },
      ],
    });
  });

  it("asks only the token user's partition, and never for the points", async () => {
    const { plans, run } = setUp();

    await run();

    const [{ spec, options }] = plans.calls;
    expect(options).toEqual({ partitionKey: 'u1', maxItemCount: MAX_ITEMS_PER_REQUEST });
    expect(spec.query).not.toMatch(/points|\*/);
  });

  it('answers an empty list for a rider without plans', async () => {
    const { run } = setUp({ documents: [FOREIGN] });

    expect((await run()).jsonBody).toEqual([]);
  });

  it('returns 401 without reading anything when the caller is not signed in', async () => {
    const { plans, run } = setUp({ authenticate: signedOut });

    expect((await run()).status).toBe(401);
    expect(plans.calls).toEqual([]);
  });
});
