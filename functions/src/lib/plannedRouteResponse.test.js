'use strict';

const { toDayRoute, toPlannedRouteResponse } = require('./plannedRouteResponse');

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

describe('toDayRoute', () => {
  const line = (count) =>
    Array.from({ length: count }, (_, index) => [50 + Math.sin(index / 700), 8 + index / 3000]);
  const RIDE = {
    points: ROUTE.points,
    checkpoints: [
      { pointIndex: 0, km: 0, seconds: 0 },
      { pointIndex: 1, km: 42.256, seconds: 3600.6 },
    ],
    heights: [
      { km: 0, elevation: 99.6 },
      { km: 42.256, elevation: 210.2 },
    ],
  };

  it('rounds everything, and is as long as it is to the last place', () => {
    expect(toDayRoute(RIDE, { hasToll: true })).toStrictEqual({
      distanceKm: 42.3,
      durationSeconds: 3601,
      hasToll: true,
      climbMetres: 111,
      highestMetres: 210,
      curviness: 0,
      checkpoints: [
        { pointIndex: 0, km: 0, seconds: 0 },
        { pointIndex: 1, km: 42.3, seconds: 3601 },
      ],
      profile: [
        [0, 100],
        [42.3, 210],
      ],
      outline: [
        [50.12346, 8.65432],
        [50.2, 8.7],
      ],
      points: [
        [50.12346, 8.65432],
        [50.2, 8.7],
      ],
    });
  });

  it('leaves out what it does not know of the heights', () => {
    const day = toDayRoute({ ...RIDE, heights: [] }, {});

    expect(day.profile).toEqual([]);
    expect(day).not.toHaveProperty('climbMetres');
    expect(day).not.toHaveProperty('highestMetres');
  });

  it('says how winding it is, to a tenth', () => {
    const points = [
      [50, 8],
      [50.1, 8.02],
      [50.2, 8],
    ];

    expect(toDayRoute({ ...RIDE, points }, {}).curviness).toBe(0.7);
  });

  it('thins a long line and still names each place by its point', () => {
    const points = line(7000);
    // On the way, where the line is nearly straight, so that nothing else would keep them.
    const places = [0, 3301, 3302, 6999];
    const checkpoints = places.map((pointIndex) => ({ pointIndex, km: pointIndex, seconds: 0 }));

    const day = toDayRoute({ ...RIDE, points, checkpoints }, {});

    expect(day.points).toHaveLength(5000);
    expect(day.outline).toHaveLength(400);
    expect([day.outline[0], day.outline.at(-1)]).toEqual([day.points[0], day.points.at(-1)]);
    const rounded = (index) => points[index].map((value) => Math.round(value * 1e5) / 1e5);
    expect(day.checkpoints.map(({ pointIndex }) => day.points[pointIndex])).toEqual(
      places.map(rounded),
    );
    expect(day.checkpoints.at(-1).pointIndex).toBe(4999);
  });
});
