'use strict';

const { deletePlan } = require('./index');
const { fakePlansContainer, cosmosError } = require('../../test/fakes/cosmosContainer');
const { signedInAs, signedOut } = require('../../test/fakes/collaborators');
const { planDocument } = require('../../test/fixtures/plans');

const PLAN = planDocument();
const FOREIGN_PLAN = planDocument({ id: '99999999-9999-4999-8999-999999999999', userId: 'u2' });

function setUp({ authenticate = signedInAs('u1') } = {}) {
  const plans = fakePlansContainer([PLAN, FOREIGN_PLAN]);
  const run = (planId = PLAN.id) =>
    deletePlan({ params: { planId } }, { authenticate, plansContainer: () => plans });
  return { plans, run };
}

describe('DELETE /api/plans/{planId}', () => {
  it("deletes the caller's plan and no other", async () => {
    const { plans, run } = setUp();

    expect(await run()).toEqual({ status: 204 });

    expect(plans.all().map(({ id }) => id)).toEqual([FOREIGN_PLAN.id]);
  });

  it('answers 204 when another request deleted it in between', async () => {
    const { plans, run } = setUp();
    plans.beforeNext('delete', () => plans.item(PLAN.id, 'u1').delete());

    expect(await run()).toEqual({ status: 204 });
  });

  it('surfaces a failed delete', async () => {
    const { plans, run } = setUp();
    plans.failOn('delete', { error: cosmosError(503, 'cosmos down') });

    await expect(run()).rejects.toThrow('cosmos down');
  });

  it("answers 404 for another rider's plan and keeps it", async () => {
    const { plans, run } = setUp();

    expect((await run(FOREIGN_PLAN.id)).status).toBe(404);
    expect(plans.all()).toHaveLength(2);
  });

  it('returns 401 without deleting anything when the caller is not signed in', async () => {
    const { plans, run } = setUp({ authenticate: signedOut });

    expect((await run()).status).toBe(401);
    expect(plans.calls).toEqual([]);
  });
});
