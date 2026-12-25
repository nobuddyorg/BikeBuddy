'use strict';

const {
  routeOf,
  stretchesOf,
  spendAllowance,
  spendAllowanceAtEnd,
  joinWithinLeg,
  joinRoutes,
  durationOf,
  chooseRoute,
} = require('./motorwayAllowance');
const { hopBetween } = require('./routeGeometry');
const { kmAt, latitudeAt, stretchBetween } = require('../../test/fixtures/stretches');

const cityStreet = stretchBetween({ fromKm: 0, toKm: 2, seconds: 300 });
const motorway = stretchBetween({ fromKm: 2, toKm: 12, motorway: true, seconds: 400 });
const countryRoad = stretchBetween({ fromKm: 12, toKm: 15, seconds: 200 });

describe('routeOf', () => {
  it('adds up the stretches and joins their lines without repeating the shared points', () => {
    const route = routeOf([{ stretches: [cityStreet, motorway] }, { stretches: [countryRoad] }]);

    expect(route).toMatchObject({ distanceKm: 15, durationSeconds: 900, motorwayKm: 10 });
    expect(route.legs).toHaveLength(2);
    expect(route.points.map(([latitude]) => Math.round(kmAt(latitude)))).toEqual(
      Array.from({ length: 16 }, (_, km) => km),
    );
  });
});

describe('stretchesOf', () => {
  it('lists the stretches of all legs in riding order', () => {
    const legs = [{ stretches: [cityStreet, motorway] }, { stretches: [countryRoad] }];
    expect(stretchesOf(legs)).toEqual([cityStreet, motorway, countryRoad]);
  });
});

describe('spendAllowance', () => {
  const oneLeg = [{ stretches: [cityStreet, motorway, countryRoad] }];

  it.each([10, 11])('refuses a route with 10 km of motorway for %i km', (allowanceKm) => {
    const cut = () => spendAllowance(oneLeg, allowanceKm);
    expect(cut).toThrow(RangeError);
    expect(cut).toThrow('the route stays within the allowance');
  });

  it('cuts the motorway at the first point past the allowance, not counting other roads', () => {
    const cut = spendAllowance(oneLeg, 3.5);

    expect(cut.ridden).toHaveLength(1);
    const [{ stretches }] = cut.ridden;
    expect(stretches[0]).toBe(cityStreet);
    expect(stretches).toHaveLength(2);
    const [, partOfMotorway] = stretches;
    expect(partOfMotorway.motorway).toBe(true);
    expect(partOfMotorway.km).toBeCloseTo(4, 6);
    expect(partOfMotorway.seconds).toBeCloseTo(160, 6);
    expect(partOfMotorway.points).toEqual(motorway.points.slice(0, 5));
    expect(cut.stop).toEqual({ lat: latitudeAt(6), lon: 0, heading: 0 });
    expect(cut.nextStop).toBe(1);
  });

  it('cuts on a point that lies exactly at the allowance', () => {
    const [start, next] = motorway.points;
    const allowanceKm = hopBetween(start, next).meters / 1000;

    expect(spendAllowance(oneLeg, allowanceKm).stop.lat).toBe(next[0]);
  });

  it.each([
    ['west', [50, 7.9], 270],
    ['a hair west of north, which rounds to north', [50.1, 7.9999], 0],
  ])('gives the direction of travel at the cut: %s', (_name, end, heading) => {
    const stretch = { ...motorway, km: 8, points: [[50, 8], end] };

    expect(spendAllowance([{ stretches: [stretch] }], 1).stop).toEqual({
      lat: end[0],
      lon: end[1],
      heading,
    });
  });

  it('takes the heading of the hop that reaches the cut, not of the first one', () => {
    const points = [
      [0, 0],
      [latitudeAt(1), 0],
      [latitudeAt(1), latitudeAt(1)],
      [latitudeAt(2), latitudeAt(1)],
    ];
    const bend = { ...motorway, km: 3, points };

    expect(spendAllowance([{ stretches: [bend] }], 1.5).stop.heading).toBe(90);
  });

  it('keeps count across legs and names the stop the ride was heading for', () => {
    const legs = [
      { stretches: [motorway] },
      { stretches: [countryRoad, stretchBetween({ fromKm: 15, toKm: 25, motorway: true })] },
      { stretches: [stretchBetween({ fromKm: 25, toKm: 30, motorway: true })] },
    ];

    const cut = spendAllowance(legs, 13.5);

    expect(cut.nextStop).toBe(2);
    expect(kmAt(cut.stop.lat)).toBeCloseTo(19, 6);
    expect(cut.ridden).toHaveLength(2);
    expect(cut.ridden[0]).toBe(legs[0]);
    expect(cut.ridden[1].stretches[0]).toBe(countryRoad);
    expect(cut.ridden[1].stretches).toHaveLength(2);
  });

  it('still moves on to a point with a heading when nothing is left at the start of a stretch', () => {
    const next = stretchBetween({ fromKm: 12, toKm: 15, motorway: true });

    const cut = spendAllowance([{ stretches: [motorway, next] }], 10);

    expect(kmAt(cut.stop.lat)).toBeCloseTo(13, 6);
    expect(cut.stop.heading).toBe(0);
  });

  it('keeps the heights up to the cut', () => {
    const [atCut, beyond] = [hopBetween(...motorway.points).meters / 1000, 1.5];
    const heights = [0, atCut, beyond].map((km) => ({ km, elevation: 100 + km }));

    const { ridden } = spendAllowance([{ stretches: [{ ...motorway, heights }] }], 0.5);

    expect(ridden[0].stretches[0].heights).toEqual(heights.slice(0, 2));
  });

  it('ends at the last point when the line is shorter than its stated length', () => {
    const understated = { ...stretchBetween({ fromKm: 0, toKm: 3, motorway: true }), km: 4 };

    const cut = spendAllowance([{ stretches: [understated] }], 3.5);

    expect(kmAt(cut.stop.lat)).toBeCloseTo(3, 6);
    expect(cut.ridden[0].stretches[0].points).toEqual(understated.points);
  });
});

describe('spendAllowanceAtEnd', () => {
  it('refuses a route that stays within the allowance', () => {
    const legs = [{ stretches: [cityStreet, motorway, countryRoad] }];
    expect(() => spendAllowanceAtEnd(legs, 10)).toThrow(RangeError);
  });

  it('keeps the last motorway kilometres of the ride, in riding order', () => {
    const legs = [{ stretches: [cityStreet, motorway] }, { stretches: [countryRoad] }];

    const cut = spendAllowanceAtEnd(legs, 3.5);

    expect(cut.ridden).toHaveLength(2);
    const [
      {
        stretches: [partOfMotorway],
      },
      rest,
    ] = cut.ridden;
    expect(partOfMotorway).toMatchObject({ motorway: true, points: motorway.points.slice(-5) });
    expect(partOfMotorway.km).toBeCloseTo(4, 6);
    expect(partOfMotorway.seconds).toBeCloseTo(160, 6);
    expect(rest).toEqual({ stretches: [countryRoad] });
    expect(cut.previousStop).toBe(0);
    expect(cut.stop).toEqual({ lat: latitudeAt(8), lon: 0, heading: 0 });
  });

  it('names the last stop before the motorway it ends with', () => {
    const legs = [
      { stretches: [cityStreet] },
      { stretches: [motorway] },
      { stretches: [countryRoad] },
    ];

    const cut = spendAllowanceAtEnd(legs, 3.5);

    expect(cut.previousStop).toBe(1);
    expect(cut.ridden).toHaveLength(2);
  });

  it('keeps the heights from the cut on, each where it was along the ride', () => {
    const heights = [
      { km: 0, elevation: 100 },
      { km: 7, elevation: 170 },
      { km: 10, elevation: 200 },
    ];

    const { ridden } = spendAllowanceAtEnd([{ stretches: [{ ...motorway, heights }] }], 3.5);

    // The last 4 of its 10 km: what was 7 km along it is 1 km after the cut.
    const [{ stretches }] = ridden;
    expect(stretches[0].heights.map(({ elevation }) => elevation)).toEqual([170, 200]);
    expect(stretches[0].heights[0].km).toBeCloseTo(1, 6);
    expect(stretches[0].heights[1].km).toBeCloseTo(4, 6);
  });

  it('leaves the legs it was given as they were', () => {
    const legs = [{ stretches: [cityStreet, motorway] }];
    const before = structuredClone(legs);

    spendAllowanceAtEnd(legs, 3.5);

    expect(legs).toEqual(before);
  });

  it.each([
    ['east', [0, 8.1], 90],
    ['west', [0, 7.9], 270],
    ['south', [-0.1, 8], 180],
  ])('gives the direction the rider joins in: %s', (_name, end, heading) => {
    const stretch = { ...motorway, km: 11, points: [[0, 8], end] };

    expect(spendAllowanceAtEnd([{ stretches: [stretch] }], 1).stop).toEqual({
      lat: 0,
      lon: 8,
      heading,
    });
  });
});

describe('joinWithinLeg', () => {
  it('makes one leg of the two that meet and leaves the others', () => {
    const [first, last] = [{ stretches: [cityStreet] }, { stretches: [countryRoad] }];
    const [until, from] = [{ stretches: [cityStreet, motorway] }, { stretches: [countryRoad] }];

    expect(joinWithinLeg([first, until], [from, last])).toEqual([
      first,
      { stretches: [cityStreet, motorway, countryRoad] },
      last,
    ]);
    expect(joinWithinLeg([until], [from])).toHaveLength(1);
  });
});

describe('joinRoutes', () => {
  it('rides the second route after the first', () => {
    const joined = joinRoutes(
      routeOf([{ stretches: [cityStreet, motorway] }]),
      routeOf([{ stretches: [countryRoad, motorway] }]),
    );

    expect(joined).toMatchObject({ distanceKm: 25, durationSeconds: 1300, motorwayKm: 20 });
    expect(joined.legs).toHaveLength(2);
    expect(joined.legs[1].stretches[0]).toBe(countryRoad);
    expect(joined.points[0]).toEqual(cityStreet.points[0]);
    expect(joined.points.at(-1)).toEqual(motorway.points.at(-1));
    expect(joined.points).toContainEqual(countryRoad.points.at(-1));
  });
});

describe('durationOf', () => {
  it('is how long a route takes', () => {
    expect(durationOf(routeOf([{ stretches: [cityStreet, motorway] }]))).toBe(700);
  });
});

describe('chooseRoute', () => {
  const route = ({ durationSeconds = 1000, motorwayKm = 0, distanceKm = 20 } = {}) => ({
    points: [],
    distanceKm,
    durationSeconds,
    motorwayKm,
  });
  const quickest = { allowanceKm: 10, costOf: durationOf };
  const shortest = { allowanceKm: 10, costOf: ({ distanceKm }) => distanceKm };

  it('takes the cheapest route within the allowance', () => {
    const quick = route({ durationSeconds: 900, motorwayKm: 10 });
    const short = route({ durationSeconds: 950, distanceKm: 15 });
    const tooMuchMotorway = route({ durationSeconds: 500, distanceKm: 5, motorwayKm: 10.1 });
    const routes = [route(), quick, short, tooMuchMotorway];

    expect(chooseRoute(routes, quickest)).toBe(quick);
    expect(chooseRoute(routes, shortest)).toBe(short);
  });

  it("keeps the routing server's order between equals", () => {
    const first = route();
    expect(chooseRoute([first, route()], quickest)).toBe(first);
  });

  it('takes a cheaper route up to 1.35 times the quickest, and none slower', () => {
    const quick = route({ durationSeconds: 1000 });
    const short = (durationSeconds) => route({ distanceKm: 10, durationSeconds });
    const atTheLimit = short(1350);

    expect(chooseRoute([quick, atTheLimit], shortest)).toBe(atTheLimit);
    expect(chooseRoute([quick, short(1351)], shortest)).toBe(quick);
  });

  it('measures the detour against routes within the allowance only', () => {
    const motorwayDash = route({ durationSeconds: 100, motorwayKm: 50 });
    const short = route({ distanceKm: 10, durationSeconds: 1100 });

    expect(chooseRoute([motorwayDash, route(), short], shortest)).toBe(short);
  });

  it.each([
    ['quickest', quickest],
    ['shortest', shortest],
  ])('takes the least motorway when no route fits, not the %s', (_name, preferences) => {
    const least = route({ durationSeconds: 5000, distanceKm: 50, motorwayKm: 11 });
    const routes = [route({ motorwayKm: 30 }), least, route({ motorwayKm: 12 })];

    expect(chooseRoute(routes, preferences)).toBe(least);
  });
});
