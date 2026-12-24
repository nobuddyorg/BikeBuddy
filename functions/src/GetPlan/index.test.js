'use strict';

const { getPlan } = require('./index');
const { fakePlansContainer } = require('../../test/fakes/cosmosContainer');
const { signedInAs, signedOut } = require('../../test/fakes/collaborators');
const { PLAN_BODY, planDocument } = require('../../test/fixtures/plans');

const PLAN = planDocument();

const run = ({ authenticate = signedInAs('u1') } = {}) =>
  getPlan(
    { params: { planId: PLAN.id } },
    { authenticate, plansContainer: () => fakePlansContainer([PLAN]) },
  );

describe('GET /api/plans/{planId}', () => {
  it('returns the plan with its stops, settings and route, and nothing Cosmos added', async () => {
    expect(await run()).toStrictEqual({
      status: 200,
      jsonBody: {
        ...PLAN_BODY,
        id: PLAN.id,
        createdAt: PLAN.createdAt,
        updatedAt: PLAN.updatedAt,
      },
    });
  });

  it("answers 404 for another rider's plan", async () => {
    expect((await run({ authenticate: signedInAs('u2') })).status).toBe(404);
  });

  it('returns 401 when the caller is not signed in', async () => {
    expect((await run({ authenticate: signedOut })).status).toBe(401);
  });
});
