'use strict';

const { planRoute } = require('./planRoute');
const { spendAllowance } = require('./motorwayAllowance');
const {
  kmAt,
  latitudeAt,
  rideBetween,
  stopAt,
  stretchBetween,
} = require('../../test/fixtures/stretches');

const START = stopAt(0);
const DESTINATION = stopAt(40);
const TRIP = { stops: [START, DESTINATION], motorwayKm: 20, curvy: false, roundTrip: false };

/** A routing server for one motorway due north with junctions at `junctionsKm`. */
function motorwayWithJunctions(junctionsKm) {
  const requests = [];
  const junctionBeyond = (km) => junctionsKm.find((junctionKm) => junctionKm > km + 0.001) ?? 40;
  const findRoutes = async (request) => {
    requests.push(request);
    const { stops, motorways } = request;
    const legs = stops.slice(1).map((to, index) => ({
      stretches: rideBetween({ from: stops[index], to, motorways, junctionBeyond }),
    }));
    return [legs];
  };
  return { requests, findRoutes };
}

/** A routing server that gives prepared answers in turn. */
function scriptedServer(answers) {
  const remaining = [...answers];
  const requests = [];
  const findRoutes = async (request) => {
    requests.push(request);
    return remaining.shift();
  };
  return { requests, findRoutes };
}

const cutsOf = (requests) => requests.filter(({ stops }) => stops[0].heading !== undefined);

describe('planRoute', () => {
  it('takes the fast route as it is when it stays within the allowance', async () => {
    const server = motorwayWithJunctions([]);

    const route = await planRoute({ ...TRIP, motorwayKm: 40.5 }, server);

    expect(route.motorwayKm).toBeCloseTo(40, 6);
    expect(server.requests).toEqual([{ stops: TRIP.stops, motorways: true, alternatives: false }]);
  });

  it('takes a fast route that uses up the allowance exactly', async () => {
    const fast = { stretches: [stretchBetween({ fromKm: 0, toKm: 20, motorway: true })] };
    const server = scriptedServer([[[fast]]]);

    const route = await planRoute(TRIP, server);

    expect(route.motorwayKm).toBe(20);
    expect(server.requests).toHaveLength(1);
  });

  it('asks only for routes that avoid motorways when none is allowed', async () => {
    const server = motorwayWithJunctions([10]);

    const route = await planRoute({ ...TRIP, motorwayKm: 0 }, server);

    expect(route.motorwayKm).toBe(0);
    expect(server.requests).toEqual([{ stops: TRIP.stops, motorways: false, alternatives: false }]);
  });

  it('leaves at an earlier exit when the first cut overshoots the next one', async () => {
    const server = motorwayWithJunctions([10, 18, 24]);

    const route = await planRoute(TRIP, server);

    expect(route.motorwayKm).toBeCloseTo(18, 6);
    expect(route.distanceKm).toBeCloseTo(40, 6);
    expect(kmAt(route.points[0][0])).toBeCloseTo(0, 6);
    expect(kmAt(route.points.at(-1)[0])).toBeCloseTo(40, 6);
  });

  it('leaves room to reach a junction, so one cut is enough where they are close', async () => {
    const server = motorwayWithJunctions([19, 21]);

    const route = await planRoute(TRIP, server);

    expect(route.motorwayKm).toBeCloseTo(19, 6);
    expect(cutsOf(server.requests)).toHaveLength(1);
  });

  it('moves the cut to before the exit it missed, not onto it', async () => {
    const server = motorwayWithJunctions([18, 21]);

    const route = await planRoute(TRIP, server);

    expect(route.motorwayKm).toBeCloseTo(18, 6);
    expect(cutsOf(server.requests)).toHaveLength(2);
  });

  it('accepts a cut that uses up the allowance exactly', async () => {
    const fast = { stretches: [stretchBetween({ fromKm: 0, toKm: 40, motorway: true })] };
    const onward = { stretches: [stretchBetween({ fromKm: 18, toKm: 20, motorway: true })] };
    const exactKm = spendAllowance([fast], 18).ridden[0].km + 2;
    const server = scriptedServer([[[fast]], [[onward]]]);

    const route = await planRoute({ ...TRIP, motorwayKm: exactKm }, server);

    expect(route.motorwayKm).toBe(exactKm);
  });

  it('still leaves by motorway when the last junction within the allowance is kilometres back', async () => {
    const server = motorwayWithJunctions([15, 20.4]);

    const route = await planRoute(TRIP, server);

    expect(route.motorwayKm).toBeCloseTo(15, 6);
  });

  it('continues from the cut with its heading, avoiding motorways', async () => {
    const server = motorwayWithJunctions([18, 24]);

    await planRoute(TRIP, server);

    const [, firstCut] = server.requests;
    expect(firstCut).toMatchObject({ motorways: false, alternatives: false });
    expect(firstCut.stops).toHaveLength(2);
    expect(firstCut.stops[0].heading).toBe(0);
    expect(kmAt(firstCut.stops[0].lat)).toBeCloseTo(18, 6);
    expect(firstCut.stops[1]).toBe(DESTINATION);
  });

  it('avoids motorways from the start after three cuts that all overshoot', async () => {
    const server = motorwayWithJunctions([24]);

    const route = await planRoute({ ...TRIP, motorwayKm: 23 }, server);

    expect(route.motorwayKm).toBe(0);
    expect(cutsOf(server.requests)).toHaveLength(3);
    expect(server.requests).toHaveLength(5);
    expect(server.requests.at(-1)).toEqual({
      stops: TRIP.stops,
      motorways: false,
      alternatives: false,
    });
  });

  it('stops cutting once the next exit is further off than the whole allowance', async () => {
    const server = motorwayWithJunctions([30]);

    const route = await planRoute({ ...TRIP, motorwayKm: 5 }, server);

    expect(route.motorwayKm).toBe(0);
    expect(cutsOf(server.requests)).toHaveLength(1);
  });

  it('does not try a cut when the allowance is too small to reach a junction', async () => {
    const server = motorwayWithJunctions([1.5]);

    const route = await planRoute({ ...TRIP, motorwayKm: 2 }, server);

    expect(route.motorwayKm).toBe(0);
    expect(cutsOf(server.requests)).toHaveLength(0);
  });

  it('finds an exit wherever the allowance ends between junctions 4 km apart', async () => {
    for (const offsetKm of [0.3, 0.9, 1.5, 2.1, 2.7, 3.3, 3.9]) {
      const junctions = Array.from({ length: 10 }, (_, index) => offsetKm + index * 4);

      const { motorwayKm } = await planRoute(TRIP, motorwayWithJunctions(junctions));

      expect(motorwayKm).toBeGreaterThan(12);
      expect(motorwayKm).toBeLessThanOrEqual(20);
    }
  });

  it('sends on only the remaining stops when the allowance runs out on a later leg', async () => {
    const stops = [START, stopAt(12), stopAt(30), DESTINATION];
    const server = motorwayWithJunctions([18, 24]);

    const route = await planRoute({ ...TRIP, stops }, server);

    for (const cut of cutsOf(server.requests)) expect(cut.stops.slice(1)).toEqual(stops.slice(2));
    expect(cutsOf(server.requests)).not.toHaveLength(0);
    expect(route.motorwayKm).toBeCloseTo(18, 6);
    expect(route.distanceKm).toBeCloseTo(40, 6);
  });

  describe('when curves are wished for', () => {
    const CURVY = { ...TRIP, curvy: true };
    const ride = ({ points, seconds = 1000, motorway = false }) => [
      { stretches: [{ motorway, km: 10, seconds, points }] },
    ];
    const STRAIGHT = [
      [50, 8],
      [50.1, 8],
      [50.2, 8],
    ];
    const WINDING = [
      [50, 8],
      [50.1, 8.02],
      [50.2, 8],
    ];
    const CITY_BLOCKS = [
      [50, 8],
      [50, 8.01],
      [50.01, 8.01],
      [50.01, 8.02],
    ];

    it('takes the winding alternative, unless told to be quick', async () => {
      const answer = [ride({ points: STRAIGHT }), ride({ points: WINDING, seconds: 1200 })];
      const curvyServer = scriptedServer([answer]);
      const quickServer = scriptedServer([answer]);

      const curvy = await planRoute({ ...CURVY, motorwayKm: 0 }, curvyServer);
      const quick = await planRoute({ ...TRIP, motorwayKm: 0 }, quickServer);

      expect(curvy.points).toEqual(WINDING);
      expect(quick.points).toEqual(STRAIGHT);
      expect(curvyServer.requests[0].alternatives).toBe(true);
      expect(quickServer.requests[0].alternatives).toBe(false);
    });

    it('takes no winding route over 1.35 times the quickest', async () => {
      const server = scriptedServer([
        [ride({ points: STRAIGHT }), ride({ points: WINDING, seconds: 1351 })],
      ]);

      expect((await planRoute({ ...CURVY, motorwayKm: 0 }, server)).points).toEqual(STRAIGHT);
    });

    it('does not take the right angles of city streets for curves', async () => {
      const server = scriptedServer([[ride({ points: CITY_BLOCKS }), ride({ points: WINDING })]]);

      expect((await planRoute({ ...CURVY, motorwayKm: 0 }, server)).points).toEqual(WINDING);
    });

    it('chooses among all fast routes within the allowance when the best one fits it', async () => {
      const server = scriptedServer([
        [
          ride({ points: STRAIGHT, motorway: true }),
          ride({ points: WINDING, seconds: 1200, motorway: true }),
        ],
      ]);

      const route = await planRoute(CURVY, server);

      expect(route.points).toEqual(WINDING);
      expect(server.requests).toEqual([{ stops: TRIP.stops, motorways: true, alternatives: true }]);
    });

    it('asks for alternatives after the cut too', async () => {
      const server = motorwayWithJunctions([18, 24]);

      await planRoute(CURVY, server);

      expect(server.requests.map(({ alternatives }) => alternatives)).toEqual([true, true, true]);
    });

    it('counts the motorway ridden before the cut when it compares the ways on', async () => {
      const fast = { stretches: [stretchBetween({ fromKm: 0, toKm: 40, motorway: true })] };
      const onwardMotorway = (km) => ({
        stretches: [stretchBetween({ fromKm: 14, toKm: 14 + km, motorway: true })],
      });
      const server = scriptedServer([
        [[fast]],
        [[onwardMotorway(4)]],
        [[onwardMotorway(10)], [onwardMotorway(2)]],
      ]);

      const route = await planRoute({ ...CURVY, motorwayKm: 20.5 }, server);

      expect(route.motorwayKm).toBeCloseTo(16, 6);
    });
  });

  describe('withinMotorwayLimit of one way', () => {
    const rideWith = (motorwayKm) => [
      [{ stretches: [stretchBetween({ fromKm: 0, toKm: motorwayKm, motorway: true })] }],
    ];

    it.each([
      [10, true],
      [11, false],
    ])('for 10 km allowed and %i km unavoidable is %s', async (motorwayKm, within) => {
      const unavoidable = async () => rideWith(motorwayKm);

      const route = await planRoute({ ...TRIP, motorwayKm: 10 }, { findRoutes: unavoidable });

      expect(route.withinMotorwayLimit).toBe(within);
    });
  });

  describe('of a round trip', () => {
    const ROUND_TRIP = { ...TRIP, roundTrip: true };
    const kmsOf = (route) => route.points.map(([latitude]) => Math.round(kmAt(latitude)));

    it('spends the allowance once per direction, the way home at its end', async () => {
      const server = motorwayWithJunctions([10, 18, 24]);

      const route = await planRoute(ROUND_TRIP, server);

      expect(route.motorwayKm).toBeCloseTo(36, 6);
      expect(route.withinMotorwayLimit).toBe(true);
      expect(route.distanceKm).toBeCloseTo(80, 6);
      expect(route.durationSeconds).toBeCloseTo(80 * 60, 4);
      expect(kmsOf(route)[0]).toBe(0);
      expect(Math.max(...kmsOf(route))).toBe(40);
      expect(kmsOf(route).at(-1)).toBe(0);
    });

    it('sends the way home up to where it joins the motorway, heading for home', async () => {
      const server = motorwayWithJunctions([18, 24]);

      await planRoute(ROUND_TRIP, server);

      const wayHome = server.requests.slice(3);
      expect(wayHome[0]).toEqual({
        stops: [DESTINATION, START],
        motorways: true,
        alternatives: true,
      });
      const [, firstJoin, secondJoin] = wayHome;
      for (const { stops, motorways } of [firstJoin, secondJoin]) {
        expect(motorways).toBe(false);
        expect(stops).toHaveLength(2);
        expect(stops[0]).toBe(DESTINATION);
        expect(stops[1].heading).toBe(180);
      }
      // The first one could only join at the junction beyond, so the next one joins nearer home.
      expect(kmAt(firstJoin.stops[1].lat)).toBeCloseTo(18, 6);
      expect(secondJoin.stops[1].lat).toBeLessThan(firstJoin.stops[1].lat);
      expect(wayHome).toHaveLength(3);
    });

    it('avoids motorways on the way home after three cuts that all overshoot', async () => {
      const server = motorwayWithJunctions([24]);

      const route = await planRoute({ ...ROUND_TRIP, motorwayKm: 23 }, server);

      expect(route.motorwayKm).toBe(0);
      expect(server.requests).toHaveLength(10);
      expect(server.requests.at(-1)).toEqual({
        stops: [DESTINATION, START],
        motorways: false,
        alternatives: true,
      });
    });

    it('goes home from the last stop directly, not back through the others', async () => {
      const server = motorwayWithJunctions([]);
      const stops = [START, stopAt(12), DESTINATION];

      await planRoute({ ...ROUND_TRIP, stops, motorwayKm: 0 }, server);

      expect(server.requests.map((request) => request.stops)).toEqual([
        stops,
        [DESTINATION, START],
      ]);
    });

    describe('with a choice of ways home', () => {
      const loop = (eastDegrees) => [
        [latitudeAt(40), 0],
        [latitudeAt(20), eastDegrees],
        [0, 0],
      ];
      const way = (points, seconds = 1000) => [
        { stretches: [{ motorway: false, km: 40, seconds, points }] },
      ];
      const WAY_OUT = loop(0).toReversed();
      const SAME_ROAD = loop(0);
      const OTHER_ROAD = loop(0.1);

      it.each([true, false])(
        'takes the one that repeats the way out least (curvy: %s)',
        async (curvy) => {
          const server = scriptedServer([[way(WAY_OUT)], [way(SAME_ROAD), way(OTHER_ROAD, 1300)]]);

          const route = await planRoute({ ...ROUND_TRIP, motorwayKm: 0, curvy }, server);

          expect(route.points).toEqual([...WAY_OUT, ...OTHER_ROAD]);
          expect(server.requests.map(({ alternatives }) => alternatives)).toEqual([curvy, true]);
        },
      );

      it('repeats the way out rather than take over 1.35 times as long', async () => {
        const server = scriptedServer([[way(WAY_OUT)], [way(SAME_ROAD), way(OTHER_ROAD, 1351)]]);

        const route = await planRoute({ ...ROUND_TRIP, motorwayKm: 0 }, server);

        expect(route.points).toEqual([...WAY_OUT, ...SAME_ROAD]);
      });
    });

    it.each([
      ['both directions use up exactly their own', [10, 10], true],
      ['only the way out exceeds it', [11, 0], false],
      ['only the way home exceeds it', [0, 11], false],
    ])('is within the limit per direction: %s', async (_label, [outKm, homeKm], within) => {
      const unavoidable = (km) => ({
        stretches: [stretchBetween({ fromKm: 0, toKm: km, motorway: true })],
      });
      const findRoutes = async ({ stops }) => [
        [unavoidable(stops[0] === DESTINATION ? homeKm : outKm)],
      ];

      const route = await planRoute({ ...ROUND_TRIP, motorwayKm: 10 }, { findRoutes });

      expect(route.motorwayKm).toBeCloseTo(outKm + homeKm, 6);
      expect(route.withinMotorwayLimit).toBe(within);
    });
  });
});
