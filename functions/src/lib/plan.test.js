'use strict';

const {
  planSchema,
  planChangeSchema,
  newPlanDocument,
  changedPlanDocument,
  toPlanResponse,
  toPlanSummaryResponse,
  toPlanOutlineResponse,
} = require('./plan');
const { MAX_ROUTE_POINTS } = require('./plannedRouteResponse');
const {
  PLAN_BODY,
  PLAN_WITHOUT_ROUTE,
  PLAN_FIGURES,
  PLAN_POINTS,
  planDocument,
  planDocumentWithoutRoute,
} = require('../../test/fixtures/plans');

const { route: ROUTE } = PLAN_BODY;
const [START, DESTINATION] = PLAN_BODY.stops;
const accepts = (plan) => planSchema.safeParse(plan).success;
const acceptsRoute = (change) => accepts({ ...PLAN_BODY, route: { ...ROUTE, ...change } });
const without = (item, fields) =>
  Object.fromEntries(Object.entries(item).filter(([field]) => !fields.includes(field)));
const AVOIDED = ['avoidTolls', 'avoidFerries'];
const pointsOf = (count) => Array.from({ length: count }, () => [50, 8]);

describe('planSchema', () => {
  it('keeps a complete plan as it is', () => {
    expect(planSchema.parse(PLAN_BODY)).toStrictEqual(PLAN_BODY);
  });

  it('avoids neither tolls nor ferries where an older page says nothing of them', () => {
    const older = without(PLAN_BODY, AVOIDED);

    expect(planSchema.parse(older)).toStrictEqual(PLAN_BODY);
    expect(planSchema.parse({ ...older, avoidTolls: true, avoidFerries: true })).toMatchObject({
      avoidTolls: true,
      avoidFerries: true,
    });
  });

  it('keeps whether and where the route has a toll or a ferry, once that is known', () => {
    const route = { ...ROUTE, hasToll: true, hasFerry: false, tolls: [[0, 5.5]], ferries: [] };

    expect(planSchema.parse({ ...PLAN_BODY, route }).route).toStrictEqual(route);
  });

  it('accepts a plan no route was found for', () => {
    expect(planSchema.parse(PLAN_WITHOUT_ROUTE)).toStrictEqual(PLAN_WITHOUT_ROUTE);
  });

  it('strips what a plan does not have, on the plan, its stops and its route', () => {
    const plan = planSchema.parse({
      ...PLAN_BODY,
      id: 'chosen',
      userId: 'u2',
      stops: [{ ...START, note: 'x' }, DESTINATION],
      route: { ...ROUTE, legs: [] },
    });

    expect(plan).toStrictEqual(PLAN_BODY);
  });

  it('trims the names', () => {
    const plan = planSchema.parse({
      ...PLAN_BODY,
      name: '  Odenwald ',
      stops: [{ ...START, name: ' Frankfurt ' }, DESTINATION],
    });

    expect(plan.name).toBe('Odenwald');
    expect(plan.stops[0].name).toBe('Frankfurt');
  });

  it.each([
    ['no name', { name: undefined }],
    ['a blank name', { name: '  ' }],
    ['a name over 200 characters', { name: 'x'.repeat(201) }],
    ['one stop', { stops: [START] }],
    ['eleven stops', { stops: Array(11).fill(START) }],
    ['a stop off the globe', { stops: [START, { lat: 91, lon: 8 }] }],
    ['a blank stop name', { stops: [START, { ...DESTINATION, name: ' ' }] }],
    ['a stop name over 200 characters', { stops: [START, { ...START, name: 'x'.repeat(201) }] }],
    ['a motorway allowance over 100 km', { motorwayKm: 101 }],
    ['curvy that is not a boolean', { curvy: 'yes' }],
    ['tolls to avoid that are not a boolean', { avoidTolls: 'yes' }],
    ['ferries to avoid that are not a boolean', { avoidFerries: 1 }],
    ['no round trip choice', { roundTrip: undefined }],
    ['a route that is null', { route: null }],
  ])('refuses %s', (_title, change) => {
    expect(accepts({ ...PLAN_BODY, ...change })).toBe(false);
  });

  it('accepts ten stops', () => {
    expect(accepts({ ...PLAN_BODY, stops: Array(10).fill(START) })).toBe(true);
  });

  it.each([
    ['one point', { points: pointsOf(1) }],
    ['as many points as a planned route has', { points: pointsOf(MAX_ROUTE_POINTS) }],
    ['figures of zero', { distanceKm: 0, durationSeconds: 0, motorwayKm: 0 }],
    [
      'the corners of the map',
      {
        points: [
          [-90, -180],
          [90, 180],
        ],
      },
    ],
  ])('accepts a route with %s', (_title, change) => {
    expect(acceptsRoute(change)).toBe(true);
  });

  it.each([
    ['no point', { points: [] }],
    ['more points than a planned route has', { points: pointsOf(MAX_ROUTE_POINTS + 1) }],
    ['a latitude off the globe', { points: [[90.1, 8]] }],
    ['a longitude off the globe', { points: [[50, 180.1]] }],
    ['a point with an elevation', { points: [[50, 8, 100]] }],
    ['a negative distance', { distanceKm: -1 }],
    ['a negative duration', { durationSeconds: -1 }],
    ['negative motorway kilometres', { motorwayKm: -1 }],
    ['a toll that ends nowhere', { tolls: [[3]] }],
    ['a ferry before the start', { ferries: [[-1, 3]] }],
    ['no word on the motorway limit', { withinMotorwayLimit: undefined }],
  ])('refuses a route with %s', (_title, change) => {
    expect(acceptsRoute(change)).toBe(false);
  });
});

describe('planChangeSchema', () => {
  it('takes a plan with the time it was opened at', () => {
    const change = { ...PLAN_BODY, updatedAt: '2026-01-02T10:00:00.000Z' };

    expect(planChangeSchema.parse(change)).toStrictEqual(change);
  });

  it.each([
    ['without it', PLAN_BODY],
    ['with one that is not a time', { ...PLAN_BODY, updatedAt: 'yesterday' }],
    ['that is no valid plan', { updatedAt: '2026-01-02T10:00:00.000Z' }],
  ])('refuses a change %s', (_title, change) => {
    expect(planChangeSchema.safeParse(change).success).toBe(false);
  });
});

describe('newPlanDocument', () => {
  const create = (plan) =>
    newPlanDocument({
      planId: 'p1',
      userId: 'u1',
      plan,
      createdAt: new Date('2026-03-01T12:00:00.000Z'),
    });

  it('stores the points beside the figures of the route', () => {
    expect(create(PLAN_BODY)).toStrictEqual({
      ...PLAN_WITHOUT_ROUTE,
      id: 'p1',
      userId: 'u1',
      schemaVersion: 2,
      route: PLAN_FIGURES,
      points: PLAN_POINTS,
      createdAt: '2026-03-01T12:00:00.000Z',
      updatedAt: '2026-03-01T12:00:00.000Z',
    });
  });

  it('has neither where no route was found', () => {
    const document = create(PLAN_WITHOUT_ROUTE);

    expect(document).not.toHaveProperty('route');
    expect(document).not.toHaveProperty('points');
  });
});

describe('changedPlanDocument', () => {
  const change = (plan) =>
    changedPlanDocument(
      { ...planDocument(), _etag: '"1"' },
      { plan, updatedAt: new Date('2026-03-01T12:00:00.000Z') },
    );

  it('keeps only the id, the owner and the creation time of the stored plan', () => {
    const plan = { ...PLAN_BODY, name: 'Spessart', curvy: false };

    expect(change(plan)).toStrictEqual(
      planDocument({ name: 'Spessart', curvy: false, updatedAt: '2026-03-01T12:00:00.000Z' }),
    );
  });

  it('drops the old route when the change has none', () => {
    expect(change(PLAN_WITHOUT_ROUTE)).toStrictEqual(
      planDocumentWithoutRoute({ updatedAt: '2026-03-01T12:00:00.000Z' }),
    );
  });
});

describe('the plan responses', () => {
  const stored = { ...planDocument(), _etag: '"1"', _ts: 1 };
  const storedWithoutRoute = { ...planDocumentWithoutRoute(), _etag: '"1"', _ts: 1 };
  const { id, createdAt, updatedAt } = stored;

  it('put the points back into the route', () => {
    expect(toPlanResponse(stored)).toStrictEqual({ ...PLAN_BODY, id, createdAt, updatedAt });
  });

  it('say of a plan from before that it avoids neither tolls nor ferries', () => {
    const older = without(stored, AVOIDED);

    expect(toPlanResponse(older)).toStrictEqual(toPlanResponse(stored));
    const avoiding = { avoidTolls: true, avoidFerries: true };
    expect(toPlanResponse({ ...stored, ...avoiding })).toMatchObject(avoiding);
  });

  it('have no route where none was found', () => {
    expect(toPlanResponse(storedWithoutRoute)).toStrictEqual({
      ...PLAN_WITHOUT_ROUTE,
      id,
      createdAt,
      updatedAt,
    });
    expect(toPlanSummaryResponse(storedWithoutRoute)).toStrictEqual({
      id,
      name: 'Odenwald',
      updatedAt,
      places: ['Frankfurt'],
    });
  });

  it('sum a plan up by its name, distance and riding time', () => {
    expect(toPlanSummaryResponse(stored)).toStrictEqual({
      id,
      name: 'Odenwald',
      updatedAt,
      places: ['Frankfurt'],
      distanceKm: 84.2,
      durationSeconds: 5400,
    });
  });

  it('add the line to it, in no more points than a whole collection can be drawn with', () => {
    const points = Array.from({ length: 401 }, (_, index) => [50 + index / 1000, 8 + (index % 2)]);

    expect(toPlanOutlineResponse(stored)).toStrictEqual({
      ...toPlanSummaryResponse(stored),
      outline: PLAN_POINTS,
    });
    expect(toPlanOutlineResponse({ ...stored, points }).outline).toHaveLength(400);
  });

  it('have no line where no route was found', () => {
    expect(toPlanOutlineResponse(storedWithoutRoute)).toStrictEqual({
      ...toPlanSummaryResponse(storedWithoutRoute),
      outline: [],
    });
  });
});
