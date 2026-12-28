'use strict';

// Plans as the planner sends them, and as they are stored for `u1` unless a test says otherwise.

const PLAN_WITHOUT_ROUTE = Object.freeze({
  name: 'Odenwald',
  stops: [
    { lat: 50.1109, lon: 8.6821, name: 'Frankfurt' },
    { lat: 49.7039, lon: 9.2644 },
  ],
  motorwayKm: 10,
  curvy: true,
  roundTrip: false,
  avoidTolls: false,
  avoidFerries: false,
});
const PLAN_POINTS = [
  [50.1109, 8.6821],
  [49.9, 9],
  [49.7039, 9.2644],
];
const PLAN_FIGURES = Object.freeze({
  distanceKm: 84.2,
  durationSeconds: 5400,
  motorwayKm: 8.1,
  withinMotorwayLimit: true,
});
const PLAN_BODY = Object.freeze({
  ...PLAN_WITHOUT_ROUTE,
  route: { ...PLAN_FIGURES, points: PLAN_POINTS },
});

const planDocumentWithoutRoute = (overrides = {}) => ({
  ...PLAN_WITHOUT_ROUTE,
  id: '11111111-1111-4111-8111-111111111111',
  userId: 'u1',
  schemaVersion: 2,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-02T10:00:00.000Z',
  ...overrides,
});

const planDocument = (overrides = {}) => ({
  ...planDocumentWithoutRoute(),
  route: PLAN_FIGURES,
  points: PLAN_POINTS,
  ...overrides,
});

module.exports = {
  PLAN_BODY,
  PLAN_WITHOUT_ROUTE,
  PLAN_FIGURES,
  PLAN_POINTS,
  planDocument,
  planDocumentWithoutRoute,
};
