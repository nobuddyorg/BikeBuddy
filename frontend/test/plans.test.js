import { describe, it, expect } from 'vitest';
import {
  hasUnsavedChanges,
  planBody,
  planContent,
  planKey,
  planName,
  planSummary,
  suggestPlanName,
  plansInOrder,
  withoutPlan,
  withPlan,
} from '../src/lib/plans.js';

const FRANKFURT = { lat: 50.1106, lon: 8.6821, name: 'Frankfurt am Main' };
const RUEDESHEIM = { lat: 49.9788, lon: 7.9245, name: 'Rüdesheim am Rhein' };
const FELDBERG = { lat: 50.2325, lon: 8.4575, name: 'Großer Feldberg' };
const UNNAMED = { lat: 49.7036, lon: 9.2645 };

const PLAN = {
  name: 'Rheingau',
  stops: [FRANKFURT, RUEDESHEIM],
  motorwayKm: 20,
  curvy: true,
  roundTrip: false,
};
const SAVED = { ...PLAN, id: 'plan-1', updatedAt: '2026-12-20T10:00:00.000Z' };

const summary = (id, updatedAt) => ({ id, name: id, updatedAt });
const NEWEST = summary('newest', '2026-12-20T10:00:00.000Z');
const MIDDLE = summary('middle', '2026-12-19T10:00:00.000Z');
const OLDEST = summary('oldest', '2026-12-18T10:00:00.000Z');

describe('planKey', () => {
  it('names a plan apart from a tour of the same id', () => {
    expect(planKey('abc')).toBe('plan:abc');
  });
});

describe('suggestPlanName', () => {
  const PLANNED_ROUTE = { key: 'planner.gpxName', params: {} };

  it('names a ride after its two ends', () => {
    expect(suggestPlanName({ stops: [FRANKFURT, UNNAMED, FELDBERG], roundTrip: false })).toEqual({
      key: 'planner.suggestedName',
      params: { start: 'Frankfurt am Main', destination: 'Großer Feldberg' },
    });
  });

  it('names a round trip after its farthest stop, wherever that comes', () => {
    const rheingau = { key: 'planner.suggestedRoundTrip', params: { place: RUEDESHEIM.name } };
    expect(suggestPlanName({ stops: [FRANKFURT, RUEDESHEIM, FELDBERG], roundTrip: true })).toEqual(
      rheingau,
    );
    expect(suggestPlanName({ stops: [FRANKFURT, FELDBERG, RUEDESHEIM], roundTrip: true })).toEqual(
      rheingau,
    );
  });

  // At 60° north a degree of longitude is half as long as one of latitude.
  it('measures how far a stop is on the ground, not in degrees', () => {
    const oslo = { lat: 60, lon: 10, name: 'Oslo' };
    const east = { lat: 60, lon: 11.5, name: 'East' };
    const west = { lat: 60, lon: 8.5, name: 'West' };
    const north = { lat: 61, lon: 10, name: 'North' };
    const south = { lat: 59, lon: 10, name: 'South' };
    const named = (...others) =>
      suggestPlanName({ stops: [oslo, ...others], roundTrip: true }).params;
    expect(named(east, north)).toEqual({ place: 'North' });
    expect(named(west, south)).toEqual({ place: 'South' });
    expect(named({ ...east, lon: 13 }, north)).toEqual({ place: 'East' });
  });

  it('takes the first of two stops equally far away', () => {
    const namesake = { ...RUEDESHEIM, name: 'Bingen' };
    expect(suggestPlanName({ stops: [FRANKFURT, RUEDESHEIM, namesake], roundTrip: true })).toEqual({
      key: 'planner.suggestedRoundTrip',
      params: { place: 'Rüdesheim am Rhein' },
    });
  });

  it('takes a round trip whose start has no name', () => {
    expect(suggestPlanName({ stops: [UNNAMED, FRANKFURT], roundTrip: true })).toEqual({
      key: 'planner.suggestedRoundTrip',
      params: { place: 'Frankfurt am Main' },
    });
  });

  it('stays general while a place it needs has no name', () => {
    expect(suggestPlanName({ stops: [UNNAMED, FRANKFURT], roundTrip: false })).toEqual(
      PLANNED_ROUTE,
    );
    expect(suggestPlanName({ stops: [FRANKFURT, UNNAMED], roundTrip: false })).toEqual(
      PLANNED_ROUTE,
    );
    expect(suggestPlanName({ stops: [FRANKFURT, UNNAMED], roundTrip: true })).toEqual(
      PLANNED_ROUTE,
    );
  });

  it('stays general with fewer than two stops', () => {
    expect(suggestPlanName({ stops: [], roundTrip: true })).toEqual(PLANNED_ROUTE);
    expect(suggestPlanName({ stops: [FRANKFURT], roundTrip: false })).toEqual(PLANNED_ROUTE);
  });
});

describe('planName', () => {
  it('is what the rider typed, trimmed', () => {
    expect(planName({ typed: '  Rheingau ', suggested: 'Planned route' })).toBe('Rheingau');
  });

  it('is the suggestion for an empty field', () => {
    expect(planName({ typed: '   ', suggested: 'Planned route' })).toBe('Planned route');
  });

  it('cuts a suggestion to the 200 characters the API takes', () => {
    expect(planName({ typed: '', suggested: 'a'.repeat(201) })).toBe('a'.repeat(200));
    expect(planName({ typed: '', suggested: `${'a'.repeat(199)} b` })).toBe('a'.repeat(199));
  });
});

describe('planBody', () => {
  const route = { points: [[50, 8]], distanceKm: 80, durationSeconds: 4000 };

  it('carries the calculated route', () => {
    expect(planBody({ ...PLAN, route })).toEqual({ ...PLAN, route });
  });

  it('leaves out a route that was not found, which the API refuses as null', () => {
    expect(planBody({ ...PLAN, route: null })).toEqual(PLAN);
    expect(planBody({ ...PLAN, route: null })).not.toHaveProperty('route');
  });
});

describe('planContent', () => {
  const sent = { ...PLAN, route: null };

  it('is the same for a plan as sent and as the API stored it', () => {
    expect(planContent(SAVED)).toBe(planContent(sent));
  });

  it('differs once the plan does', () => {
    expect(planContent({ ...SAVED, name: 'Taunus' })).not.toBe(planContent(sent));
    expect(planContent({ ...SAVED, stops: [RUEDESHEIM, FRANKFURT] })).not.toBe(planContent(sent));
  });
});

describe('hasUnsavedChanges', () => {
  it('is true for a new plan from its second stop on', () => {
    expect(hasUnsavedChanges({ ...PLAN, stops: [] }, null)).toBe(false);
    expect(hasUnsavedChanges({ ...PLAN, stops: [FRANKFURT] }, null)).toBe(false);
    expect(hasUnsavedChanges(PLAN, null)).toBe(true);
  });

  it('is false for a plan as it was saved', () => {
    expect(hasUnsavedChanges(PLAN, SAVED)).toBe(false);
  });

  it.each([
    ['its name', { name: 'Taunus' }],
    ['a moved stop', { stops: [FRANKFURT, { ...RUEDESHEIM, lat: 50 }] }],
    ['the order of the stops', { stops: [RUEDESHEIM, FRANKFURT] }],
    ['the motorway limit', { motorwayKm: 25 }],
    ['curvy roads', { curvy: false }],
    ['a round trip', { roundTrip: true }],
    ['tolls to avoid', { avoidTolls: true }],
    ['ferries to avoid', { avoidFerries: true }],
  ])('is true once %s changed', (_, change) => {
    expect(hasUnsavedChanges({ ...PLAN, ...change }, SAVED)).toBe(true);
  });

  it('counts no name that a place was given later', () => {
    const nameless = { ...SAVED, stops: SAVED.stops.map(({ lat, lon }) => ({ lat, lon })) };
    expect(hasUnsavedChanges(PLAN, nameless)).toBe(false);
  });

  it('is false for a saved plan with too few stops to save', () => {
    expect(hasUnsavedChanges({ ...PLAN, stops: [FRANKFURT] }, SAVED)).toBe(false);
  });
});

describe('planSummary', () => {
  const listed = {
    id: SAVED.id,
    name: SAVED.name,
    updatedAt: SAVED.updatedAt,
    places: ['Frankfurt am Main', 'Rüdesheim am Rhein'],
  };

  it('is the list entry the API sends for the plan', () => {
    const route = { points: [[50, 8]], distanceKm: 80, durationSeconds: 4000, motorwayKm: 3 };
    expect(planSummary({ ...SAVED, route })).toEqual({
      ...listed,
      distanceKm: 80,
      durationSeconds: 4000,
    });
  });

  it('leaves out the stops that have no name', () => {
    expect(planSummary({ ...SAVED, stops: [FRANKFURT, UNNAMED] }).places).toEqual([FRANKFURT.name]);
  });

  it('has no figures without a route', () => {
    expect(planSummary({ ...SAVED, route: null })).toStrictEqual(listed);
    expect(planSummary(SAVED)).toStrictEqual(listed);
  });
});

describe('withoutPlan and withPlan', () => {
  it('removes only the plan', () => {
    expect(withoutPlan([NEWEST, MIDDLE, OLDEST], 'middle')).toEqual([NEWEST, OLDEST]);
  });

  it('puts a plan back in its place, newest first', () => {
    expect(withPlan([NEWEST, OLDEST], MIDDLE)).toEqual([NEWEST, MIDDLE, OLDEST]);
  });

  it('replaces the entry of a plan saved again and moves it to the top', () => {
    const saved = { ...OLDEST, name: 'renamed', updatedAt: '2026-12-21T10:00:00.000Z' };
    expect(withPlan([NEWEST, MIDDLE, OLDEST], saved)).toEqual([saved, NEWEST, MIDDLE]);
  });
});

describe('plansInOrder', () => {
  const HARZ = { ...summary('harz', '2026-12-20T10:00:00.000Z'), name: 'Harz', distanceKm: 210 };
  const TAUNUS = { ...summary('taunus', '2026-12-19T10:00:00.000Z'), name: 'Taunus' };
  const ALB = {
    ...summary('alb', '2026-12-18T10:00:00.000Z'),
    name: 'Schwäbische Alb',
    distanceKm: 90,
  };
  const show = (view) =>
    plansInOrder([TAUNUS, ALB, HARZ], { sort: 'date-desc', locale: 'de', ...view });

  it('lists the plans themselves, the last changed first', () => {
    expect(show({})).toEqual([HARZ, TAUNUS, ALB]);
  });

  it('orders them by name and by length; one without a route has none', () => {
    expect(show({ sort: 'name-desc' })).toEqual([TAUNUS, ALB, HARZ]);
    expect(show({ sort: 'length-asc' })).toEqual([TAUNUS, ALB, HARZ]);
    expect(show({ sort: 'length-desc' })).toEqual([HARZ, ALB, TAUNUS]);
  });
});
