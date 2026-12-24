'use strict';

const { loadOwnedPlan } = require('./ownedPlan');
const { fakePlansContainer } = require('../../test/fakes/cosmosContainer');
const { signedInAs, signedOut } = require('../../test/fakes/collaborators');
const { planDocument } = require('../../test/fixtures/plans');

const PLAN = planDocument();
const FOREIGN_PLAN = planDocument({ id: '99999999-9999-4999-8999-999999999999', userId: 'u2' });

function setUp({ authenticate = signedInAs('u1') } = {}) {
  const plans = fakePlansContainer([PLAN, FOREIGN_PLAN]);
  const load = (planId) =>
    loadOwnedPlan({ params: { planId } }, { authenticate, plansContainer: () => plans });
  return { plans, load };
}

describe('loadOwnedPlan', () => {
  it("reads the plan from the token user's partition", async () => {
    const { plans, load } = setUp();

    const { user, plan } = await load(PLAN.id);

    expect(user).toEqual({ userId: 'u1' });
    expect(plan).toMatchObject(PLAN);
    expect(plans.calls).toEqual([{ operation: 'read', id: PLAN.id, partitionKey: 'u1' }]);
  });

  it.each([
    ["another rider's plan", FOREIGN_PLAN.id],
    ['a plan that does not exist', '88888888-8888-4888-8888-888888888888'],
  ])('answers 404 for %s', async (_title, planId) => {
    const { load } = setUp();

    expect(await load(planId)).toEqual({
      response: { status: 404, jsonBody: { error: 'errors.planNotFound' } },
    });
  });

  it('answers 400 for a malformed id without a read', async () => {
    const { plans, load } = setUp();

    expect(await load('not-a-uuid')).toEqual({
      response: { status: 400, jsonBody: { error: 'errors.invalidId' } },
    });
    expect(plans.calls).toEqual([]);
  });

  it('answers 401 without a read when the caller is not signed in', async () => {
    const { plans, load } = setUp({ authenticate: signedOut });

    expect(await load(PLAN.id)).toEqual({
      response: { status: 401, jsonBody: { error: 'errors.unauthorized' } },
    });
    expect(plans.calls).toEqual([]);
  });
});
