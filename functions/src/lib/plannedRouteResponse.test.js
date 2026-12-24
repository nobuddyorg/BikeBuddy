'use strict';

const { toPlannedRouteResponse } = require('./plannedRouteResponse');

const ROUTE = {
  points: [
    [50.1234567, 8.6543219],
    [50.2, 8.7],
  ],
  distanceKm: 42.256,
  durationSeconds: 3600.6,
  motorwayKm: 19.94,
  withinMotorwayLimit: true,
};

describe('toPlannedRouteResponse', () => {
  it('rounds to a metre, a tenth of a kilometre and a second', () => {
    expect(toPlannedRouteResponse(ROUTE)).toStrictEqual({
      points: [
        [50.12346, 8.65432],
        [50.2, 8.7],
      ],
      distanceKm: 42.3,
      durationSeconds: 3601,
      motorwayKm: 19.9,
      withinMotorwayLimit: true,
    });
  });

  it('says when a direction exceeds the motorway allowance', () => {
    const response = toPlannedRouteResponse({ ...ROUTE, withinMotorwayLimit: false });
    expect(response.withinMotorwayLimit).toBe(false);
  });

  it('sends only what the planner shows', () => {
    expect(toPlannedRouteResponse({ ...ROUTE, stretches: [] })).not.toHaveProperty('stretches');
  });

  it('thins a long route to 5000 points, keeping both ends', () => {
    const points = Array.from({ length: 6000 }, (_, index) => [
      50 + Math.sin(index / 1000),
      8 + Math.cos(index / 1000),
    ]);

    const response = toPlannedRouteResponse({ ...ROUTE, points });

    expect(response.points).toHaveLength(5000);
    expect(response.points[0]).toEqual([50, 9]);
    expect(response.points.at(-1)).toEqual([49.71962, 8.95989]);
  });
});
