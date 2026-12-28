'use strict';

const { planDay } = require('./planDay');
const { NoRouteError } = require('./valhalla');
const { motorwayWithJunctions, scriptedServer } = require('../../test/fixtures/routingServers');
const { kmAt, latitudeAt, stopAt, stretchBetween } = require('../../test/fixtures/stretches');

const JUNCTIONS = [4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76];
const HOME = stopAt(0);
const VALLEY = stopAt(30);
const PASS = stopAt(50);
const HOTEL = stopAt(80);
const RIDE = {
  places: [HOME, VALLEY, PASS, HOTEL],
  motorwayKm: 0,
  motorwayAt: 'start',
  curvy: false,
  transfer: false,
  avoid: [],
  avoidTolls: false,
  avoidFerries: false,
};
const LOOP = { ...RIDE, places: [HOTEL, PASS, HOTEL] };

const roadIn = ({ requests }) =>
  requests.map(({ stops }) => stops.map(({ lat }) => Number(kmAt(lat).toFixed(6))));
const stopsOf = ({ checkpoints, points }) =>
  checkpoints.map(({ pointIndex }) => Math.round(kmAt(points[pointIndex][0])));

describe('a day without motorway', () => {
  it('is one request for all its places, with what to avoid and for the heights', async () => {
    const server = motorwayWithJunctions(JUNCTIONS);
    const closed = { lat: latitudeAt(20), lon: 0 };

    const day = await planDay({ ...RIDE, avoid: [closed], avoidFerries: true }, server);

    expect(server.requests).toEqual([
      {
        stops: RIDE.places,
        motorways: false,
        alternatives: false,
        avoid: [closed],
        avoidTolls: false,
        avoidFerries: true,
        heights: true,
      },
    ]);
    expect(day).toMatchObject({ distanceKm: 80, motorwayKm: 0, withinMotorwayLimit: true });
  });

  it('says how far and how long it is to each place, up to the whole of it', async () => {
    const day = await planDay(RIDE, motorwayWithJunctions(JUNCTIONS));

    expect(day.checkpoints.map(({ km, seconds }) => [km, seconds])).toEqual([
      [0, 0],
      [30, 1800],
      [50, 3000],
      [80, 4800],
    ]);
    expect(day.checkpoints.at(-1)).toEqual({
      pointIndex: day.points.length - 1,
      km: day.distanceKm,
      seconds: day.durationSeconds,
    });
    expect(stopsOf(day)).toEqual([0, 30, 50, 80]);
  });

  it('takes a winding road where the rider wants one', async () => {
    const ride = (points) => [
      { stretches: [{ ...stretchBetween({ fromKm: 0, toKm: 20 }), points }] },
    ];
    const winding = [
      [50, 8],
      [50.1, 8.02],
      [50.2, 8],
    ];
    const straight = [
      [50, 8],
      [50.2, 8],
    ];
    const wish = { ...RIDE, places: [HOME, HOTEL] };
    const answers = [[ride(straight), ride(winding)]];

    const curvy = scriptedServer(answers);
    expect((await planDay({ ...wish, curvy: true }, curvy)).points).toEqual(winding);
    expect(curvy.requests[0].alternatives).toBe(true);
    expect((await planDay(wish, scriptedServer(answers))).points).toEqual(straight);
  });

  it('fails with the server where there is no road', async () => {
    const findRoutes = async () => {
      throw new NoRouteError('error 442');
    };
    await expect(planDay(RIDE, { findRoutes })).rejects.toBeInstanceOf(NoRouteError);
  });
});

describe('the motorway of a day with stops', () => {
  const FAST = { ...RIDE, motorwayKm: 20 };

  it.each(['start', 'end', 'both'])('is at the %s, over all the stops', async (motorwayAt) => {
    const server = motorwayWithJunctions(JUNCTIONS);

    const day = await planDay({ ...FAST, motorwayAt }, server);

    expect(day.motorwayKm).toBeGreaterThan(motorwayAt === 'both' ? 30 : 12);
    expect(day.motorwayKm).toBeLessThanOrEqual(motorwayAt === 'both' ? 40 : 20);
    expect(day.withinMotorwayLimit).toBe(true);
    expect(day.distanceKm).toBe(80);
    expect(stopsOf(day)).toEqual([0, 30, 50, 80]);
    expect(day.checkpoints.map(({ km }) => km)).toEqual([0, 30, 50, 80]);
    expect(server.requests.length).toBeLessThanOrEqual(5);
  });

  it('is asked for around the stops between', async () => {
    const start = motorwayWithJunctions(JUNCTIONS);
    const end = motorwayWithJunctions(JUNCTIONS);
    const both = motorwayWithJunctions(JUNCTIONS);

    await planDay({ ...FAST, motorwayAt: 'start' }, start);
    await planDay({ ...FAST, motorwayAt: 'end' }, end);
    await planDay({ ...FAST, motorwayAt: 'both' }, both);

    expect(roadIn(start)[1].map(Math.round)).toEqual([18, 30, 50, 80]);
    expect(roadIn(end)[1].map(Math.round)).toEqual([0, 30, 50, 62]);
    expect(roadIn(both)[1].map(Math.round)).toEqual([18, 30, 50, 62]);
    const [first, ...others] = both.requests[1].stops;
    expect([first.heading, others.at(-1).heading]).toEqual([0, 0]);
  });

  it('may reach over a stop from either side', async () => {
    const places = [HOME, stopAt(10), VALLEY, stopAt(70), HOTEL];
    const server = motorwayWithJunctions(JUNCTIONS);

    const day = await planDay({ ...FAST, places, motorwayAt: 'both' }, server);

    expect(roadIn(server)[1].map(Math.round)).toEqual([19, 30, 62]);
    expect(day.checkpoints.map(({ km }) => km)).toEqual([0, 10, 30, 70, 80]);
    expect(stopsOf(day)).toEqual([0, 10, 30, 70, 80]);
  });

  it('takes the quickest way when both ends together allow its motorway', async () => {
    const server = motorwayWithJunctions(JUNCTIONS);
    const allowed = { ...FAST, motorwayKm: 40.5, motorwayAt: 'both' };

    expect((await planDay(allowed, server)).motorwayKm).toBe(80);
    expect(server.requests).toHaveLength(1);

    const oneEnd = motorwayWithJunctions(JUNCTIONS);
    await planDay({ ...allowed, motorwayAt: 'end' }, oneEnd);
    expect(oneEnd.requests.length).toBeGreaterThan(1);
  });

  it('cuts both ends again where the junctions are too far off', async () => {
    const server = motorwayWithJunctions([15, 19.9, 60.1, 65]);

    const day = await planDay({ ...FAST, motorwayKm: 19, motorwayAt: 'both' }, server);

    expect(day.motorwayKm).toBeCloseTo(30, 1);
    expect(server.requests).toHaveLength(3);
  });

  it('is none where no junction is within reach, after five requests at most', async () => {
    const server = motorwayWithJunctions([24, 56]);

    const day = await planDay({ ...FAST, motorwayKm: 23, motorwayAt: 'both' }, server);

    expect(day.motorwayKm).toBe(0);
    expect(server.requests.length).toBeLessThanOrEqual(5);
  });
});

describe('a transfer day', () => {
  it('is the quickest way in one request, and never over a limit', async () => {
    const server = motorwayWithJunctions(JUNCTIONS);

    const day = await planDay({ ...RIDE, transfer: true }, server);

    expect(day).toMatchObject({ motorwayKm: 80, withinMotorwayLimit: true, distanceKm: 80 });
    expect(day.checkpoints).toHaveLength(4);
    expect(server.requests).toMatchObject([
      { stops: RIDE.places, motorways: true, alternatives: false },
    ]);
  });
});

describe('a loop', () => {
  it('with one stop goes there and takes other roads home', async () => {
    const way = (points) => [
      { stretches: [{ ...stretchBetween({ fromKm: 50, toKm: 80 }), points }] },
    ];
    const there = [
      [latitudeAt(80), 0],
      [latitudeAt(50), 0],
    ];
    const elsewhere = [there[1], [latitudeAt(65), 0.1], there[0]];
    const server = scriptedServer([[way(there)], [way(there.toReversed()), way(elsewhere)]]);

    const day = await planDay(LOOP, server);

    expect(server.requests).toMatchObject([
      { stops: [HOTEL, PASS], motorways: false, alternatives: false, heights: true },
      { stops: [PASS, HOTEL], motorways: false, alternatives: true, heights: true },
    ]);
    expect(day.points.map(([, lon]) => lon)).toEqual([0, 0, 0.1, 0]);
    expect(day.checkpoints).toEqual([
      { pointIndex: 0, km: 0, seconds: 0 },
      { pointIndex: 1, km: 30, seconds: 1800 },
      { pointIndex: 3, km: 60, seconds: 3600 },
    ]);
  });

  it.each([
    ['start', [true, false]],
    ['end', [false, true]],
    ['both', [true, true]],
  ])('with one stop has its motorway at the %s', async (motorwayAt, prefersMotorway) => {
    const server = motorwayWithJunctions(JUNCTIONS);

    const day = await planDay({ ...LOOP, motorwayKm: 9, motorwayAt }, server);

    const firstTo = (place) =>
      server.requests.find(({ stops }) => stops.at(-1) === place && stops[0].heading === undefined);
    expect([PASS, HOTEL].map((place) => firstTo(place).motorways)).toEqual(prefersMotorway);
    expect(day.motorwayKm > 9).toBe(motorwayAt === 'both');
    expect(day.motorwayKm).toBeGreaterThan(0);
    expect(day.withinMotorwayLimit).toBe(true);
    expect(server.requests.length).toBeLessThanOrEqual(10);
  });

  it('is asked for in one when it leads past its start on the way', async () => {
    const server = motorwayWithJunctions(JUNCTIONS);

    await planDay({ ...RIDE, places: [HOTEL, PASS, HOTEL, VALLEY] }, server);

    expect(roadIn(server)).toEqual([[80, 50, 80, 30]]);
  });

  it('prefers bends on the way out where the rider wants them', async () => {
    const server = motorwayWithJunctions(JUNCTIONS);

    await planDay({ ...LOOP, curvy: true }, server);

    expect(server.requests[0].alternatives).toBe(true);
  });

  it.each([
    ['two stops', [HOTEL, PASS, VALLEY, HOTEL]],
    ['another place to sleep at the same latitude', [HOTEL, PASS, { ...HOTEL, lon: 0.5 }]],
    ['another place to sleep at the same longitude', [HOTEL, PASS, stopAt(70)]],
  ])('is one ride through all places with %s', async (_name, places) => {
    const server = motorwayWithJunctions(JUNCTIONS);

    await planDay({ ...LOOP, places }, server);

    expect(server.requests.map(({ stops }) => stops)).toEqual([places]);
  });
});

describe('what the ride leads over', () => {
  const PLAIN = stretchBetween({ fromKm: 0, toKm: 10 });
  const answering = (...stretches) =>
    scriptedServer([[stretches.map((each) => ({ stretches: [each] }))]]);

  it.each([
    ['toll', 'hasToll'],
    ['ferry', 'hasFerry'],
    ['timeRestricted', 'hasTimeRestrictions'],
  ])('is told of a %s anywhere on it', async (fact, field) => {
    const flags = { hasToll: false, hasFerry: false, hasTimeRestrictions: false };
    const special = { ...PLAIN, [fact]: true };

    expect(await planDay(RIDE, answering(PLAIN, special, PLAIN))).toMatchObject({
      ...flags,
      [field]: true,
    });
    expect(await planDay(RIDE, answering(PLAIN))).toMatchObject(flags);
  });

  it('says from and to which kilometre tolls and ferries are, two in a row as one', async () => {
    const [toll, ferry] = [
      { ...PLAIN, toll: true },
      { ...PLAIN, ferry: true },
    ];

    const day = await planDay(RIDE, answering(toll, PLAIN, toll, toll, ferry, PLAIN, ferry));

    expect(day.tolls).toEqual([
      [0, 10],
      [20, 40],
    ]);
    expect(day.ferries).toEqual([
      [40, 50],
      [60, 70],
    ]);
    expect(await planDay(RIDE, answering(PLAIN))).toMatchObject({ tolls: [], ferries: [] });
  });

  it('says how high it is, each height so far from the start', async () => {
    const [first, second] = [10, 5].map((toKm) => stretchBetween({ fromKm: 0, toKm }));
    const day = await planDay(
      RIDE,
      answering(
        {
          ...first,
          heights: [
            { km: 0, elevation: 100.4 },
            { km: 7, elevation: 600 },
          ],
        },
        {
          ...second,
          heights: [
            { km: 0.04, elevation: 550 },
            { km: 5, elevation: 700 },
          ],
        },
      ),
    );

    expect(day).toMatchObject({
      profile: [
        [0, 100],
        [7, 600],
        [10, 550],
        [15, 700],
      ],
      climbMetres: 650,
      highestMetres: 700,
    });
  });
});
