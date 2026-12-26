'use strict';

const { ISO_TIMESTAMP_PATTERN, SAMPLE_PLAN } = require('./api');
const { connectHarness } = require('./harness');

const PLAN_ID = '22222222-2222-4222-8222-222222222222';
const NEW_PLAN = { ...SAMPLE_PLAN, id: PLAN_ID };
// JSON leaves an undefined field out.
const PLAN_WITHOUT_ROUTE = { ...SAMPLE_PLAN, route: undefined };

let harness;
let rider;

beforeAll(async () => {
  harness = await connectHarness();
});

// A rider per test: each starts without plans.
beforeEach(() => {
  rider = harness.newUser();
});

afterEach(async () => {
  await rider.api.deleteAccount();
});

const save = ({ planId, ...body }) =>
  rider.api.sendJson(`/plans/${planId}`, { method: 'PUT', body });

describe('POST and GET /api/plans', () => {
  test('a saved plan is read back whole, and listed with the names of its stops alone', async () => {
    const created = await rider.api.sendJson('/plans', { method: 'POST', body: NEW_PLAN });

    expect(created.status).toBe(201);
    const summary = await created.json();
    expect(summary).toEqual({
      id: PLAN_ID,
      name: SAMPLE_PLAN.name,
      updatedAt: expect.stringMatching(ISO_TIMESTAMP_PATTERN),
      places: ['Marienplatz'],
      distanceKm: 58.3,
      durationSeconds: 3600,
    });
    expect(created.headers.get('location')).toBe(`/api/v1/plans/${summary.id}`);
    expect(await rider.api.readJson(`/plans/${summary.id}`)).toEqual({
      ...SAMPLE_PLAN,
      id: summary.id,
      createdAt: summary.updatedAt,
      updatedAt: summary.updatedAt,
    });
    expect(await rider.api.readJson('/plans')).toEqual([summary]);
  });

  test('a plan sent twice, even at once, is stored once; the others answer 409', async () => {
    const send = () => rider.api.sendJson('/plans', { method: 'POST', body: NEW_PLAN });

    const responses = await Promise.all([send(), send(), send()]);
    const late = await send();

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409, 409]);
    expect(late.status).toBe(409);
    expect(await late.json()).toEqual({ error: 'errors.planChanged' });
    expect(await rider.api.readJson('/plans')).toHaveLength(1);
  });

  test("a plan with the id of another rider's is the caller's own and leaves theirs", async () => {
    const other = harness.newUser();
    try {
      await other.api.createPlan({ ...NEW_PLAN, name: 'Theirs' });

      await rider.api.createPlan({ ...NEW_PLAN, name: 'Mine' });

      expect((await rider.api.readJson(`/plans/${PLAN_ID}`)).name).toBe('Mine');
      expect((await other.api.readJson(`/plans/${PLAN_ID}`)).name).toBe('Theirs');
    } finally {
      await other.api.deleteAccount();
    }
  });

  test('the list has the last saved plan first, with or without a route', async () => {
    const first = await rider.api.createPlan({ ...SAMPLE_PLAN, name: 'First' });
    const withoutRoute = await rider.api.createPlan({ ...PLAN_WITHOUT_ROUTE, name: 'Second' });

    expect(await rider.api.readJson('/plans')).toEqual([withoutRoute, first]);
    expect(Object.keys(withoutRoute).sort()).toEqual(['id', 'name', 'places', 'updatedAt']);
    expect(await rider.api.readJson(`/plans/${withoutRoute.id}`)).not.toHaveProperty('route');
  });

  test('a plan is neither a tour nor on the map', async () => {
    await rider.api.createPlan();

    expect(await rider.api.readJson('/tours')).toEqual([]);
    expect(await rider.api.readJson('/map')).toEqual([]);
  });

  test('a plan with one stop answers 400 and is not stored', async () => {
    const response = await rider.api.sendJson('/plans', {
      method: 'POST',
      body: { ...NEW_PLAN, stops: SAMPLE_PLAN.stops.slice(1) },
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'errors.planInvalid' });
    expect(await rider.api.readJson('/plans')).toEqual([]);
  });

  describe('a plan in a body longer than any client sends', () => {
    // Spaces are JSON too, so only the length can be what is refused.
    const paddedPlan = (megabytes) =>
      Buffer.from(JSON.stringify(NEW_PLAN).padEnd(megabytes * 1024 * 1024));
    const saveRaw = (init) =>
      rider.api.request('/plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        ...init,
      });

    test.each([
      ['with its Content-Length', () => ({ body: paddedPlan(1) })],
      [
        'without one (chunked)',
        () => ({ body: ReadableStream.from([paddedPlan(1)]), duplex: 'half' }),
      ],
    ])('answers 400 %s and is not stored', async (_title, longBody) => {
      const response = await saveRaw(longBody());

      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'errors.planInvalid' });
      expect(await rider.api.readJson('/plans')).toEqual([]);
    });

    // The Functions host refuses it before any handler runs, so without an error key.
    test('is refused by the host past FUNCTIONS_REQUEST_BODY_SIZE_LIMIT', async () => {
      const response = await saveRaw({ body: paddedPlan(13) });

      expect(response.status).toBe(500);
      expect(await response.text()).toBe('');
      expect(await rider.api.readJson('/plans')).toEqual([]);
    });
  });
});

describe('PUT /api/plans/{planId}', () => {
  test('a save without a route removes the stored one', async () => {
    const { id, updatedAt } = await rider.api.createPlan();

    const response = await save({ ...PLAN_WITHOUT_ROUTE, name: 'Changed', planId: id, updatedAt });

    expect(response.status).toBe(200);
    const changed = await response.json();
    expect(Date.parse(changed.updatedAt)).toBeGreaterThan(Date.parse(updatedAt));
    expect(await rider.api.readJson(`/plans/${id}`)).toEqual({
      ...PLAN_WITHOUT_ROUTE,
      name: 'Changed',
      id,
      createdAt: updatedAt,
      updatedAt: changed.updatedAt,
    });
  });

  test('of saves racing from one version, exactly one wins and the others answer 409', async () => {
    const { id, updatedAt } = await rider.api.createPlan();
    const names = ['Laptop', 'Phone', 'Tablet', 'Desktop'];

    const responses = await Promise.all(
      names.map((name) => save({ ...SAMPLE_PLAN, name, planId: id, updatedAt })),
    );

    const statuses = responses.map(({ status }) => status);
    expect([...statuses].sort()).toEqual([200, 409, 409, 409]);
    const winner = statuses.indexOf(200);
    const answers = await Promise.all(responses.map((response) => response.json()));
    expect(answers[winner].name).toBe(names[winner]);
    for (const refusal of answers.toSpliced(winner, 1)) {
      expect(refusal).toEqual({ error: 'errors.planChanged' });
    }
    expect(await rider.api.readJson('/plans')).toEqual([answers[winner]]);
  });

  test('a later save from an old version answers 409 and changes nothing', async () => {
    const { id, updatedAt } = await rider.api.createPlan();
    expect((await save({ ...SAMPLE_PLAN, name: 'Newer', planId: id, updatedAt })).status).toBe(200);

    const stale = await save({ ...SAMPLE_PLAN, name: 'Stale', planId: id, updatedAt });

    expect(stale.status).toBe(409);
    expect((await rider.api.readJson(`/plans/${id}`)).name).toBe('Newer');
  });
});

describe('DELETE /api/plans/{planId}', () => {
  test('removes that plan only; opening, saving or deleting it then answers 404', async () => {
    const kept = await rider.api.createPlan({ ...SAMPLE_PLAN, name: 'Kept' });
    const { id, updatedAt } = await rider.api.createPlan();

    expect((await rider.api.request(`/plans/${id}`, { method: 'DELETE' })).status).toBe(204);

    expect(await rider.api.readJson('/plans')).toEqual([kept]);
    const afterwards = await Promise.all([
      rider.api.request(`/plans/${id}`),
      save({ ...SAMPLE_PLAN, planId: id, updatedAt }),
      rider.api.request(`/plans/${id}`, { method: 'DELETE' }),
    ]);
    for (const response of afterwards) {
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'errors.planNotFound' });
    }
  });
});
