// The static suite's saved plans: /api/v1/plans over plans kept in memory. No Playwright here:
// functions/test/unit/e2eMockContract.test.js sends the same requests to the real handlers (#574).
import {
  PLAN_CHANGED,
  PLAN_NOT_FOUND,
  planDetail,
  planSummary,
  storedRoute,
  type MockPlan,
} from './api-responses';

/** What the planner sends: a whole plan, a new one with its `id`, a change with the `updatedAt` it was opened with. */
export type PlanBody = Omit<MockPlan, 'id' | 'createdAt' | 'updatedAt'>;

interface PlanStore {
  plans: MockPlan[];
  now?: () => Date;
}

export function createPlanApi({ plans, now = () => new Date() }: PlanStore) {
  let stored = [...plans];
  const find = (planId: string) => stored.find(({ id }) => id === planId);
  const storedFields = ({ route, ...plan }: PlanBody) => ({
    name: plan.name,
    stops: plan.stops,
    motorwayKm: plan.motorwayKm,
    curvy: plan.curvy,
    roundTrip: plan.roundTrip,
    avoidTolls: plan.avoidTolls,
    avoidFerries: plan.avoidFerries,
    ...(route && { route: storedRoute(route) }),
  });

  return {
    /** The plans as stored now, for a spec to check. */
    stored: () => stored,
    list: () => ({
      status: 200,
      body: [...stored]
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
        .map(planSummary),
    }),
    read: (planId: string) => {
      const plan = find(planId);
      return plan ? { status: 200, body: planDetail(plan) } : { status: 404, body: PLAN_NOT_FOUND };
    },
    create: ({ id, ...body }: PlanBody & { id: string }) => {
      if (find(id)) return { status: 409, body: PLAN_CHANGED };
      const savedAt = now().toISOString();
      const plan = { ...storedFields(body), id, createdAt: savedAt, updatedAt: savedAt };
      stored = [...stored, plan];
      return { status: 201, body: planSummary(plan) };
    },
    change: (planId: string, { updatedAt, ...body }: PlanBody & { updatedAt: string }) => {
      const before = find(planId);
      if (!before) return { status: 404, body: PLAN_NOT_FOUND };
      if (before.updatedAt !== updatedAt) return { status: 409, body: PLAN_CHANGED };
      const { id, createdAt } = before;
      const plan = { ...storedFields(body), id, createdAt, updatedAt: now().toISOString() };
      stored = stored.map((other) => (other.id === planId ? plan : other));
      return { status: 200, body: planSummary(plan) };
    },
    remove: (planId: string) => {
      if (!find(planId)) return { status: 404, body: PLAN_NOT_FOUND };
      stored = stored.filter(({ id }) => id !== planId);
      return { status: 204, body: undefined };
    },
  };
}

export type PlanApi = ReturnType<typeof createPlanApi>;
