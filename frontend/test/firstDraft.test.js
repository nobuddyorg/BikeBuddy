import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  cutDays,
  daysFor,
  daysOfDraft,
  draftOf,
  draftRequest,
  MAX_DRAFT_DAYS,
  ridesOfDraft,
  withTown,
} from '../src/lib/firstDraft.js';
import { tripOf } from '../src/lib/tripDrafts.js';
import { activeDays, nightRuns } from '../src/lib/tripDays.js';
import { daysFromRides } from '../src/lib/tripRides.js';
import { VOSGES_ROUTE } from './draftRoute.js';

const hours = (count) => count * 3600;
const at = (name, lat, lon = 7) => ({ name, lat, lon });

// Due north: 100 km of road on a line of 111 km, the first 60 km at twice the pace and more.
const SOUTH = at('South', 48);
const NORTH = at('North', 49);
const NORTHWARD = {
  points: Array.from({ length: 11 }, (_, step) => [48 + step / 10, 7]),
  distanceKm: 100,
  durationSeconds: 9000,
  hasFerry: false,
  pace: [
    [0, 0],
    [60, 3600],
    [100, 9000],
  ],
};
/** A kilometre of that road, in degrees. */
const latAt = (km) => 48 + km / 100;

const northward = (days, wishes = []) =>
  draftOf(NORTHWARD, { places: [SOUTH, ...wishes, NORTH], division: { days } }).draft;
const kmsOfNights = ({ nights }) => nights.map(({ km }) => Math.round(km * 10) / 10);
const namesOf = (rides) => rides.map(({ places }) => places.map(({ name }) => name));

describe('cutting a route into days', () => {
  it('takes as many days as it needs at so many hours a day', () => {
    const daysOf = (count) => daysFor({ seconds: hours(count), hoursPerDay: 5 });

    expect([3, 5, 20, 20.1, 21].map(daysOf)).toEqual([1, 1, 4, 5, 5]);
  });

  it('gives equal days', () => {
    expect(cutDays({ seconds: hours(20), days: 4 })).toEqual([5, 10, 15].map(hours));
    expect(cutDays({ seconds: hours(21), days: 5 })).toEqual([4.2, 8.4, 12.6, 16.8].map(hours));
    expect(cutDays({ seconds: hours(18), days: 4 })).toEqual([4.5, 9, 13.5].map(hours));
  });

  it('needs no cut for one day', () => {
    expect(cutDays({ seconds: hours(3), days: 1 })).toEqual([]);
  });

  it('cuts at whole seconds', () => {
    expect(cutDays({ seconds: 100, days: 3 })).toEqual([33, 67]);
  });
});

describe('what is asked for', () => {
  it('is the way over the wishes to the end, with the motorway as a trip has it', () => {
    const places = [{ ...SOUTH, countryCode: 'FR' }, at('Middle', 48.5), NORTH];

    expect(draftRequest({ places, isRoundTrip: false })).toEqual({
      wish: {
        stops: [
          { lat: 48, lon: 7 },
          { lat: 48.5, lon: 7 },
          { lat: 49, lon: 7 },
        ],
        motorwayKm: 20,
        curvy: false,
        roundTrip: false,
      },
    });
  });

  it('leaves the way home of a round trip to the server, which looks for other roads', () => {
    const { wish } = draftRequest({ places: [SOUTH, NORTH, SOUTH], isRoundTrip: true });

    expect(wish).toMatchObject({
      stops: [
        { lat: 48, lon: 7 },
        { lat: 49, lon: 7 },
      ],
      roundTrip: true,
    });
  });

  it('may be 1,500 km', () => {
    const places = [at('', 0, 0), at('', 0, 13.489824088780956)];

    expect(draftRequest({ places, isRoundTrip: false })).toHaveProperty('wish');
  });

  it('is nothing where the places are more than 1,500 km apart in all', () => {
    // 1° of a meridian is 111.19 km.
    const upTo = (lat) => ({ places: [at('', 40), at('', lat), at('', 40)], isRoundTrip: true });

    expect(draftRequest(upTo(46.7))).toHaveProperty('wish');
    expect(draftRequest(upTo(46.8))).toEqual({
      refused: 'tooFar',
      km: expect.closeTo(1512.25, 1),
    });
  });
});

describe('a first draft', () => {
  it('cuts by riding time and not by kilometres', () => {
    const draft = northward(2);

    expect(kmsOfNights(draft)).toEqual([66.7]);
    expect(draft.nights[0]).toMatchObject({
      seconds: 4500,
      place: { name: '', lat: expect.closeTo(latAt(66.667), 4), lon: 7 },
    });
  });

  it('takes the days from the hours a day', () => {
    const places = [SOUTH, NORTH];
    const daysAt = (hoursPerDay) =>
      draftOf(NORTHWARD, { places, division: { hoursPerDay } }).draft.nights.length + 1;

    expect([3, 2.5, 1].map(daysAt)).toEqual([1, 1, 3]);
  });

  it('is refused above 14 days', () => {
    const wish = (hoursPerDay) => ({ places: [SOUTH, NORTH], division: { hoursPerDay } });

    expect(MAX_DRAFT_DAYS).toBe(14);
    expect(draftOf(NORTHWARD, wish(2.5 / 14)).draft.nights).toHaveLength(13);
    expect(draftOf(NORTHWARD, wish(2.5 / 15))).toEqual({ refused: 'tooLong', days: 15 });
  });

  it('is none from a place to itself', () => {
    const nowhere = { ...NORTHWARD, distanceKm: 0, durationSeconds: 0, pace: [[0, 0]] };

    expect(draftOf(nowhere, { places: [SOUTH, SOUTH], division: { days: 2 } })).toEqual({
      refused: 'noRoad',
    });
  });

  it('says of each day where it ends, how far and how long it is, and has its line', () => {
    const [first, last] = daysOfDraft(northward(2));

    expect(first).toMatchObject({ km: expect.closeTo(66.667, 2), seconds: 4500 });
    expect(last).toMatchObject({ place: NORTH, km: expect.closeTo(33.333, 2), seconds: 4500 });
    // 48.0 to 48.6, and the cut; from the cut 48.7 to 49.0.
    expect(first.points).toHaveLength(8);
    expect(first.points[0]).toEqual([48, 7]);
    expect(last.points).toHaveLength(5);
    expect(last.points[0]).toEqual(first.points.at(-1));
    expect(last.points.at(-1)).toEqual([49, 7]);
  });

  it('has the points of the route once', () => {
    const [first, last] = daysOfDraft(withTown(northward(2), { index: 0, town: at('T', 48.7) }));

    expect(first.points).toHaveLength(8);
    expect(last.points).toHaveLength(4);
  });
});

describe('the town of a night', () => {
  // A little beside the road, 5 km north of the cut.
  const TOWN = {
    ...at('La Bresse', latAt(71.667), 7.05),
    detail: 'Vosges',
    countryCode: 'FR',
    regionCodes: ['FR-88'],
  };

  it('takes the place of the cut, and the day ends where the road passes it', () => {
    const { nights } = withTown(northward(2), { index: 0, town: TOWN });
    const [{ km, seconds, place }] = nights;

    expect(place).toEqual({
      ...at('La Bresse', TOWN.lat, 7.05),
      countryCode: 'FR',
      regionCodes: ['FR-88'],
    });
    expect(km).toBeCloseTo(71.667, 2);
    expect(seconds).toBe(5175);
  });

  it('changes no other night', () => {
    const draft = northward(3);
    const { nights } = withTown(draft, { index: 1, town: at('T', latAt(80)) });

    expect(nights[0]).toEqual(draft.nights[0]);
    expect(nights[1].km).toBeCloseTo(80, 5);
    expect(nights).toHaveLength(2);
  });

  it('moves the cut by a third of the way to its neighbours at most', () => {
    // 50.0 and 77.8 km into the ride.
    const kmsWith = (town, index = 0) => kmsOfNights(withTown(northward(3), { index, town }));

    expect(kmsOfNights(northward(3))).toEqual([50, 77.8]);
    expect(kmsWith(at('T', latAt(70)))).toEqual([59.3, 77.8]);
    expect(kmsWith(at('T', latAt(20)))).toEqual([33.3, 77.8]);
    expect(kmsWith(at('T', latAt(99)), 1)).toEqual([50, 85.2]);
    expect(kmsWith(at('T', latAt(55)), 1)).toEqual([50, 68.5]);
  });

  it('moves the cut by 20 km at most', () => {
    const long = {
      ...NORTHWARD,
      distanceKm: 1000,
      pace: [
        [0, 0],
        [1000, 9000],
      ],
    };
    const { draft } = draftOf(long, { places: [SOUTH, NORTH], division: { days: 2 } });
    const kmsWith = (lat) => kmsOfNights(withTown(draft, { index: 0, town: at('T', lat) }));

    expect(kmsWith(48.9)).toEqual([520]);
    expect(kmsWith(48.1)).toEqual([480]);
  });

  it('is measured on the ground, where a degree to the east is shorter than one to the north', () => {
    const { draft } = draftOf(
      {
        ...NORTHWARD,
        points: [
          [48, 7],
          [49, 8],
        ],
      },
      { places: [SOUTH, at('East', 49, 8)], division: { days: 2 } },
    );
    const { nights } = withTown(draft, { index: 0, town: at('T', 48.8) });

    expect(kmsOfNights(draft)).toEqual([66.7]);
    expect(nights[0].km).toBeCloseTo(100 * ((0.8 * 111.2 ** 2) / (111.2 ** 2 + 73.6 ** 2)), 0);
  });

  it('is not looked for farther along, where the road comes nearer to it', () => {
    // North, a loop to the east, and back over the place 40 km after the cut.
    const route = {
      points: [
        [48, 7],
        [48.5, 7],
        [48.5, 7.3],
        [48.45, 7.3],
        [48.45, 6.9],
        [48, 6.9],
      ],
      distanceKm: 170,
      durationSeconds: 1700,
      pace: [
        [0, 0],
        [170, 1700],
      ],
    };
    const wish = { places: [SOUTH, at('End', 48, 6.9)], division: { days: 4 } };
    const { draft } = draftOf(route, wish);
    const [before] = draft.nights;
    const [after] = withTown(draft, { index: 0, town: at('T', 48.449, 7.02) }).nights;

    expect(before.km).toBeCloseTo(42.5, 5);
    expect(after.km).toBeGreaterThan(47);
    expect(after.km).toBeLessThan(53);
  });

  it('is where the road passes it first', () => {
    // Out and back on the same road, which the turn cuts in two.
    const there = NORTHWARD.points;
    const thereAndBack = {
      points: [...there, ...there.toReversed().slice(1)],
      distanceKm: 200,
      durationSeconds: 7200,
      pace: [
        [0, 0],
        [200, 7200],
      ],
    };
    const wish = { places: [SOUTH, NORTH, SOUTH], division: { days: 2 } };
    const { draft } = draftOf(thereAndBack, wish);

    expect(kmsOfNights(draft)).toEqual([100]);
    // A tenth of a kilometre nearer on the way back is the same road.
    const moved = withTown(draft, { index: 0, town: at('T', latAt(90)) });
    expect(kmsOfNights(moved)).toEqual([90]);
  });

  it('gives only its name where the day before or after would end there too', () => {
    const draft = northward(3);
    const [first, second] = draft.nights;
    const isKept = (town, index) => {
      const { km, place } = withTown(draft, { index, town }).nights[index];
      const night = draft.nights[index];
      expect(place).toMatchObject({ name: 'T', countryCode: 'FR' });
      return km === night.km && place.lat === night.place.lat && place.lon === night.place.lon;
    };
    const town = ({ lat, lon }) => ({ ...at('T', lat, lon), countryCode: 'FR' });

    expect(isKept(town(SOUTH), 0)).toBe(true);
    expect(isKept(town(second.place), 0)).toBe(true);
    expect(isKept(town(first.place), 1)).toBe(true);
    expect(isKept(town(NORTH), 1)).toBe(true);
    // About 200 and 300 m from there.
    expect(isKept(town({ lat: 48.0018, lon: 7 }), 0)).toBe(true);
    expect(isKept(town({ lat: 48.0027, lon: 7 }), 0)).toBe(false);
  });

  it('is found also where the ride ends with time that takes no road', () => {
    const waiting = {
      ...NORTHWARD,
      pace: [
        [0, 0],
        [100, 1000],
        [100, 9000],
      ],
    };
    const { draft } = draftOf(waiting, { places: [SOUTH, NORTH], division: { days: 2 } });

    const { nights } = withTown(draft, { index: 0, town: at('T', 49.01) });

    expect(nights[0]).toMatchObject({ km: 100, seconds: 9000 });
  });
});

describe('the days of a trip out of a draft', () => {
  const named = (draft) =>
    draft.nights.reduce(
      (current, { place }, index) =>
        withTown(current, { index, town: { ...place, name: `Night ${index + 1}` } }),
      draft,
    );

  it('go from night to night, with the wishes as stops of the day that passes them', () => {
    const wishes = [at('A', latAt(20)), at('B', latAt(30), 7.01), at('C', latAt(90))];

    expect(namesOf(ridesOfDraft(named(northward(3, wishes))))).toEqual([
      ['South', 'A', 'B', 'Night 1'],
      ['Night 1', 'Night 2'],
      ['Night 2', 'C', 'North'],
    ]);
  });

  it('have no stop where the rider sleeps', () => {
    const draft = northward(3, [at('Asleep', latAt(50.1)), at('Awake', latAt(51))]);
    const { nights } = named(draft);

    expect(nights[0].km).toBeCloseTo(50, 5);
    expect(namesOf(ridesOfDraft(named(draft)))).toEqual([
      ['South', 'Night 1'],
      ['Night 1', 'Awake', 'Night 2'],
      ['Night 2', 'North'],
    ]);
  });

  it('keep the order of the wishes on a road that is ridden twice', () => {
    const there = NORTHWARD.points;
    const route = {
      points: [...there, ...there.toReversed().slice(1)],
      distanceKm: 200,
      durationSeconds: 7200,
      pace: [
        [0, 0],
        [200, 7200],
      ],
    };
    const places = [SOUTH, at('Pass', latAt(80)), at('Valley', latAt(40)), SOUTH];
    const { draft } = draftOf(route, { places, division: { days: 4 } });

    expect(namesOf(ridesOfDraft(named(draft)))).toEqual([
      ['South', 'Night 1'],
      ['Night 1', 'Pass', 'Night 2'],
      ['Night 2', 'Night 3'],
      ['Night 3', 'Valley', 'South'],
    ]);
  });

  it('have what lies past the end in the last of them', () => {
    const wishes = [at('Beyond', 49.01), at('Farther', 49.02)];

    expect(namesOf(ridesOfDraft(named(northward(2, wishes)))).at(-1)).toEqual([
      ...['Night 1', 'Beyond', 'Farther', 'North'],
    ]);
  });

  it('have no title', () => {
    expect(ridesOfDraft(northward(1))).toEqual([{ title: '', places: [SOUTH, NORTH] }]);
  });
});

describe('a week in the Vosges', () => {
  const FRANKFURT = at('Frankfurt', 50.11, 8.68);
  const places = [
    FRANKFURT,
    at('Gérardmer', 48.07, 6.88),
    at('Le Markstein', 47.9, 7.1),
    at('Colmar', 48.08, 7.36),
    FRANKFURT,
  ];
  const draftWith = (division) => draftOf(VOSGES_ROUTE, { places, division }).draft;
  const offsets = fc.array(
    fc.tuple(
      fc.double({ min: -0.09, max: 0.09, noNaN: true }),
      fc.double({ min: -0.13, max: 0.13, noNaN: true }),
    ),
    { minLength: 13, maxLength: 13 },
  );

  it('becomes four days at five hours a day, and an ordinary trip', () => {
    const towns = ['Bad Bergzabern', 'La Bresse', 'Baden-Baden'];
    const draft = towns.reduce(
      (current, name, index) => {
        const { lat, lon } = current.nights[index].place;
        return withTown(current, { index, town: at(name, lat + 0.03, lon + 0.02) });
      },
      draftWith({ hoursPerDay: 5 }),
    );
    let count = 0;
    const newId = () => `id-${(count += 1)}`;
    const { trip } = tripOf(daysFromRides(ridesOfDraft(draft), { newId }), {
      id: 't',
      name: 'Vosges',
      newId,
    });

    expect(trip.stays.map(({ name, status }) => [name, status])).toEqual(
      towns.map((name) => [name, 'idea']),
    );
    expect(trip.days.map(({ stops }) => stops.map(({ name }) => name))).toEqual([
      [],
      ['Gérardmer'],
      ['Le Markstein', 'Colmar'],
      [],
    ]);
    expect(trip.days.at(-1).end).toEqual({ kind: 'start' });
  });

  it('is whole again when its days are put together, wherever the towns lie', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 14 }), offsets, (days, moves) => {
        const start = draftWith({ days });
        const draft = start.nights.reduce(
          (current, { place }, index) =>
            withTown(current, {
              index,
              town: at(`T${index}`, place.lat + moves[index][0], place.lon + moves[index][1]),
            }),
          start,
        );
        const read = daysOfDraft(draft);
        const sum = (field) => read.reduce((total, day) => total + day[field], 0);

        expect(read).toHaveLength(days);
        expect(Math.min(...read.map(({ km }) => km))).toBeGreaterThan(0);
        expect(sum('km')).toBeCloseTo(VOSGES_ROUTE.distanceKm, 5);
        expect(sum('seconds')).toBe(VOSGES_ROUTE.durationSeconds);
        const wishes = ridesOfDraft(draft).flatMap(({ places: [, ...ahead] }) =>
          ahead.slice(0, -1),
        );
        const order = wishes.map((wish) => places.indexOf(wish));
        expect(order).toEqual(order.toSorted((one, other) => one - other));
      }),
    );
  });

  it('sleeps somewhere else each night', () => {
    const draft = draftWith({ days: 14 });
    let count = 0;
    const newId = () => `id-${(count += 1)}`;
    // The search knows one town for all of them.
    const colmar = draft.nights.reduce(
      (current, _, index) => withTown(current, { index, town: at('Colmar', 48.08, 7.36) }),
      draft,
    );
    const { trip } = tripOf(daysFromRides(ridesOfDraft(colmar), { newId }), {
      id: 't',
      name: 'V',
      newId,
    });

    expect(activeDays(trip)).toHaveLength(14);
    expect(nightRuns(trip).every((nights) => nights.length === 1)).toBe(true);
  });
});
