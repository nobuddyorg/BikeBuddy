'use strict';

const { toDayRoute, toPlannedRouteResponse } = require('./plannedRouteResponse');

const roads = (...stretches) => ({ stretches });
const ROUTE = {
  legs: [roads({ km: 20, seconds: 1200 }), roads({ km: 22.256, seconds: 2400.6 })],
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
      hasToll: false,
      hasFerry: false,
      tolls: [],
      ferries: [],
      pace: [
        [0, 0],
        [20, 1200],
        [42.3, 3601],
      ],
    });
  });

  it('says when a direction exceeds the motorway allowance', () => {
    const response = toPlannedRouteResponse({ ...ROUTE, withinMotorwayLimit: false });
    expect(response.withinMotorwayLimit).toBe(false);
  });

  it('sends only what the planner shows', () => {
    expect(toPlannedRouteResponse(ROUTE)).not.toHaveProperty('legs');
  });

  it.each([
    ['toll', { hasToll: true, hasFerry: false, tolls: [[21, 30]], ferries: [] }],
    ['ferry', { hasToll: false, hasFerry: true, tolls: [], ferries: [[21, 30]] }],
  ])('says that a %s is on the way', (fact, said) => {
    const onward = roads({ km: 1, seconds: 60 }, { km: 9, seconds: 900, [fact]: true });

    expect(toPlannedRouteResponse({ ...ROUTE, legs: [ROUTE.legs[0], onward] })).toMatchObject(said);
  });

  it('names the pace in at most a hundred steps, the last one at the end', () => {
    const short = roads(...Array.from({ length: 1000 }, () => ({ km: 0.5, seconds: 40 })));
    const route = { ...ROUTE, legs: [short], durationSeconds: 40_000 };

    const { pace } = toPlannedRouteResponse(route);

    expect(pace).toHaveLength(101);
    expect(pace.slice(0, 3)).toEqual([
      [0, 0],
      [5, 400],
      [10, 800],
    ]);
    expect(pace.at(-1)).toEqual([500, 40_000]);
  });

  it('names the end also right after a step', () => {
    const legs = [roads({ km: 50, seconds: 3000 }, { km: 0.1, seconds: 5 })];

    const { pace } = toPlannedRouteResponse({ ...ROUTE, legs, durationSeconds: 3005 });

    expect(pace.slice(1)).toEqual([
      [50, 3000],
      [50.1, 3005],
    ]);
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
