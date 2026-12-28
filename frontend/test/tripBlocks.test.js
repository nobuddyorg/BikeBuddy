import { describe, it, expect } from 'vitest';
import {
  addDay,
  addLoopDay,
  joinDays,
  makeMovable,
  moveDay,
  moveDayOut,
  removeDay,
  restoreDay,
  reverseDay,
  setDaySettings,
  setPlanB,
  setRestDays,
  skipDay,
  splitDay,
  swapPlanB,
} from '../src/lib/tripBlocks.js';
import { addDays } from '../src/lib/localDates.js';
import { dayDates, dayKind } from '../src/lib/tripDays.js';
import { applied, expectSkipped, idMaker, ideaNames, outline, stayStates } from './trips.setup.js';
import { DAY_IDS, STAY_IDS, STOP_IDS, TRIP_BODY, TRIP_LINE_ID } from './trips.js';

const { d1, d2, d3, d4, d5, d6 } = DAY_IDS;
const { W, C, T } = STAY_IDS;
const { a, b, c, e } = STOP_IDS;
const ids = idMaker();
const [N, X, Y] = [ids(), ids(), ids()];
const gone = { refused: 'gone' };
const nothingToDo = { refused: 'nothingToDo' };
const nightAt = (stayId) => ({ kind: 'stay', stayId });

const withDays = (changes, trip = TRIP_BODY) => ({
  ...trip,
  days: trip.days.map((day) => ({ ...day, ...changes[day.id] })),
});
const order = (trip) => outline(trip).map((day) => day.slice(0, day.indexOf(':')));
const dayOf = (trip, dayId) => trip.days.find(({ id }) => id === dayId);
const stop = (id, name) => ({ id, name, lat: 49.2, lon: 8 });
const planB = { stops: [stop(Y, 'Abbey')], curvy: true };

describe('the settings of a day', () => {
  const set = (dayId, settings, trip = TRIP_BODY) => setDaySettings(trip, { dayId, settings });

  it('are stored where they differ from what applies anyway', () => {
    const settings = { departMinute: 510, motorwayKm: 20, curvy: true, transfer: true };
    const trip = applied(TRIP_BODY, set(d2, settings));
    const back = { departMinute: 540, motorwayKm: 0, curvy: false, transfer: false };

    expect(dayOf(trip, d2)).toEqual({ ...TRIP_BODY.days[1], ...settings });
    expect(applied(trip, set(d2, back, trip))).toEqual(TRIP_BODY);
    expect(set(d2, back)).toEqual(nothingToDo);
  });

  it('go back to those of the trip', () => {
    const avoid = [{ lat: 48, lon: 7 }];
    const trip = withDays({ [d2]: { breakMinutes: 40, avoid } });

    expect(applied(trip, set(d2, { breakMinutes: undefined, avoid: [] }, trip))).toEqual(TRIP_BODY);
  });

  it('are kept on a day whose route is still to come', () => {
    const trip = withDays({ [d6]: { end: { kind: 'open' } } });

    expect(dayOf(applied(trip, set(d6, { motorwayKm: 0 }, trip)), d6).motorwayKm).toBe(0);
  });

  it('are refused on a day that is gone or keeps its exact line', () => {
    const line = withDays({ [d5]: { lineId: TRIP_LINE_ID } });
    const settings = [
      ...[{ curvy: true }, { motorwayKm: 5 }, { motorwayAt: 'both' }, { transfer: true }],
      { avoid: [{ lat: 1, lon: 1 }] },
      { avoidTolls: true },
      { avoidFerries: true },
    ];

    expect(set('nobody', { title: 'x' })).toEqual(gone);
    for (const setting of settings)
      expect(set(d5, setting, line)).toEqual({ refused: 'exactLine' });
    expect(dayOf(applied(line, set(d5, { title: 'x', departMinute: 1 }, line)), d5).title).toBe(
      'x',
    );
    expectSkipped(TRIP_BODY, { kind: 'changeDay', dayId: 'nobody', changes: { title: 'x' } });
  });
});

describe('a skipped day', () => {
  it('keeps everything and comes back as it was', () => {
    const trip = applied(TRIP_BODY, skipDay(TRIP_BODY, { dayId: d2 }));

    expect(dayDates(trip).get(d6)).toBe('2027-06-07');
    expect(dayKind(trip, d3)).toBe('ride');
    expect(applied(trip, restoreDay(trip, { dayId: d2 }))).toEqual(TRIP_BODY);
    expect(restoreDay(TRIP_BODY, { dayId: d2 })).toEqual(nothingToDo);
  });

  it('cannot be the last one there is', () => {
    const trip = { ...TRIP_BODY, days: TRIP_BODY.days.slice(0, 1) };

    expect(skipDay(trip, { dayId: d1 })).toEqual({ refused: 'lastDay' });
    expect(removeDay(trip, { dayId: d1 })).toEqual({ refused: 'lastDay' });
  });
});

describe('a removed day', () => {
  it('leaves its stops and its note among the ideas', () => {
    const trip = withDays({
      [d2]: {
        ...{ title: 'Over the hills', note: 'Fill up', planB },
        stops: [...TRIP_BODY.days[1].stops, { ...stop(X, ''), through: true }],
      },
    });
    const removed = applied(trip, removeDay(trip, { dayId: d2 }));

    expect(order(removed)).toEqual(['d1', 'd3', 'd4', 'd5', 'd6']);
    expect(removed.ideas[0]).toEqual({ id: d2, name: 'Over the hills', note: 'Fill up' });
    expect(ideaNames(removed).slice(1)).toEqual([
      ...['Château du Haut-Barr', 'Mont Sainte-Odile', 'Abbey'],
    ]);
    expect(stayStates(removed)[1]).toBe('C booked');
  });

  it('names its note after the first of its words, never in the middle of a sign', () => {
    const named = (note) => {
      const trip = withDays({ [d3]: { note } });
      return ideaNames(applied(trip, removeDay(trip, { dayId: d3 })));
    };

    expect(named(' ')).toEqual([]);
    expect(named(`  ${'x'.repeat(300)}`)).toEqual(['x'.repeat(200)]);
    expect(named(`${'x'.repeat(199)}\u{1F3CD}`)).toEqual(['x'.repeat(199)]);
    expect(named(`${'x'.repeat(198)}\u{1F3CD}y`)).toEqual([`${'x'.repeat(198)}\u{1F3CD}`]);
    expect(named(`\u{1F3CD} y`)).toEqual([`\u{1F3CD} y`]);
  });

  it('leaves the booking to cancel, and the next day starts from the day before', () => {
    const trip = applied(TRIP_BODY, removeDay(TRIP_BODY, { dayId: d1 }));

    expect(stayStates(trip)[0]).toBe('W toCancel');
    expect(removeDay(TRIP_BODY, { dayId: 'nobody' })).toEqual(gone);
  });

  it('makes no idea an alternative to nothing', () => {
    expect(stayStates(applied(TRIP_BODY, removeDay(TRIP_BODY, { dayId: d5 })))[2]).toBe('T idea');
  });
});

describe('plan B', () => {
  const settings = {
    ...{ motorwayKm: 5, motorwayAt: 'end', curvy: false, avoid: [{ lat: 1, lon: 1 }] },
    ...{ avoidTolls: true, avoidFerries: false },
  };

  it('changes places with the day, whose end and times stay', () => {
    const before = withDays({ [d1]: { ...settings, departMinute: 500, title: 'Up' } });
    const trip = applied(before, setPlanB(before, { dayId: d1, planB }));
    const swapped = applied(trip, swapPlanB(trip, { dayId: d1 }));
    const { id, title, note, end } = before.days[0];

    expect(dayOf(trip, d1)).toEqual({ ...before.days[0], planB });
    expect(dayOf(swapped, d1)).toEqual({
      ...{ id, title, note, end, departMinute: 500, ...planB },
      planB: { ...settings, stops: before.days[0].stops },
    });
    expect(applied(swapped, swapPlanB(swapped, { dayId: d1 }))).toEqual(trip);
  });

  it('leaves its stops as ideas when it goes', () => {
    const trip = withDays({
      [d1]: { planB: { stops: [...planB.stops, { ...stop(X, ''), through: true }] } },
    });
    const without = applied(trip, setPlanB(trip, { dayId: d1 }));

    expect('planB' in dayOf(without, d1)).toBe(false);
    expect(ideaNames(without)).toEqual(['Abbey']);
  });

  it('takes no stop that has moved to another day since', () => {
    const trip = withDays({ [d1]: { planB } });
    const swap = swapPlanB(trip, { dayId: d1 });
    const [first, second] = [stop(Y, 'Abbey'), TRIP_BODY.days[0].stops[0]];
    const moved = withDays({ [d1]: { stops: [] }, [d3]: { stops: [first, second] } });
    const swapped = applied(moved, swap);

    expect(outline(swapped)[0]).toBe('d1:  > W');
    expect(dayOf(swapped, d1).planB).toEqual({ stops: [] });
  });

  it('is refused where there is none, or no such day', () => {
    const line = withDays({ [d5]: { lineId: TRIP_LINE_ID, planB } });

    expect(swapPlanB(TRIP_BODY, { dayId: d1 })).toEqual(nothingToDo);
    expect(swapPlanB(TRIP_BODY, { dayId: 'nobody' })).toEqual(gone);
    expect(swapPlanB(line, { dayId: d5 })).toEqual({ refused: 'exactLine' });
    expect(setPlanB(TRIP_BODY, { dayId: 'nobody', planB })).toEqual(gone);
    expectSkipped(TRIP_BODY, { kind: 'setDayVariants', dayId: 'nobody', plan: planB });
  });
});

describe('an exact line', () => {
  const line = withDays({ [d5]: { lineId: TRIP_LINE_ID } });

  it('gives way to stops', () => {
    const operation = makeMovable(line, { dayId: d5, stops: [stop(X, 'Pass'), stop(a, 'Twice')] });
    const trip = applied(line, operation);

    expect(dayOf(trip, d5)).toEqual({ ...TRIP_BODY.days[4], stops: [stop(X, 'Pass')] });
    expect(makeMovable(TRIP_BODY, { dayId: d5, stops: [stop(X, 'Pass')] })).toEqual(nothingToDo);
    expectSkipped(TRIP_BODY, { ...operation, dayId: 'nobody' });
  });

  it('cannot be turned, split or joined', () => {
    const refused = { refused: 'exactLine' };
    const at = { beforeId: '' };

    expect(reverseDay(line, { dayId: d5 })).toEqual(refused);
    expect(splitDay(line, { dayId: d5, at, newDayId: N, newStayId: X })).toEqual(refused);
    expect(joinDays(line, { dayId: d5 })).toEqual(refused);
    expect(joinDays(line, { dayId: d4 })).toEqual(refused);
  });
});

describe('a day turned round', () => {
  it('has its stops the other way and the same ends', () => {
    expect(outline(applied(TRIP_BODY, reverseDay(TRIP_BODY, { dayId: d2 })))[1]).toBe(
      'd2: c b > C',
    );
    expect(reverseDay(TRIP_BODY, { dayId: d1 })).toEqual(nothingToDo);
    expect(reverseDay(TRIP_BODY, { dayId: 'nobody' })).toEqual(gone);
  });
});

describe('the days at one hotel', () => {
  const rest = (count, { trip = TRIP_BODY, dayId = d2 } = {}) =>
    setRestDays(trip, { dayId, count, newId: idMaker(7) });

  it('get two more days of rest behind the last night', () => {
    const trip = applied(TRIP_BODY, rest(3));
    const dates = dayDates(trip);

    expect(order(trip).filter((id) => id.startsWith('d'))).toEqual([
      'd1',
      'd2',
      'd3',
      'd4',
      'd5',
      'd6',
    ]);
    expect(trip.days.slice(4, 6).map(({ id }) => dayKind(trip, id))).toEqual(['rest', 'rest']);
    expect(trip.days[4]).toMatchObject({ title: '', note: '', stops: [], end: nightAt(C) });
    expect([dates.get(d5), dates.get(d6)]).toEqual(['2027-06-09', '2027-06-10']);
  });

  it('lose the day of rest', () => {
    const trip = applied(TRIP_BODY, rest(0));

    expect(order(trip)).toEqual(['d1', 'd2', 'd4', 'd5', 'd6']);
    expect(dayDates(trip).get(d4)).toBe('2027-06-05');
  });

  it('are counted at home too, where a trip may lead between', () => {
    const between = withDays({
      [d2]: { end: { kind: 'start' } },
      [d3]: { end: { kind: 'start' } },
    });
    const three = applied(between, rest(3, { trip: between }));

    expect(three.days.map(({ id }) => dayKind(three, id))).toEqual([
      'ride',
      'ride',
      'rest',
      'rest',
      'rest',
      'ride',
      'ride',
      'ride',
    ]);
    expect(rest(3, { trip: three })).toEqual(nothingToDo);
    expect(order(applied(three, rest(0, { trip: three })))).toEqual(['d1', 'd2', 'd4', 'd5', 'd6']);
  });

  it('lose the last days of rest first, but none with a note or a title', () => {
    const three = applied(TRIP_BODY, rest(3));
    const [first, last] = [three.days[4].id, three.days[5].id];
    const left = (changes, count) => {
      const trip = withDays(changes, three);
      return order(applied(trip, rest(count, { trip })));
    };

    expect(left({}, 2)).toEqual(['d1', 'd2', 'd3', 'd4', first, 'd5', 'd6']);
    expect(left({ [last]: { note: 'Museum' } }, 2)).toEqual([
      'd1',
      'd2',
      'd3',
      'd4',
      last,
      'd5',
      'd6',
    ]);
    expect(left({ [last]: { title: 'Museum' } }, 0)).toEqual(['d1', 'd2', 'd4', last, 'd5', 'd6']);
    expect(left({ [last]: { title: ' ', note: ' ' } }, 0)).toEqual(['d1', 'd2', 'd4', 'd5', 'd6']);
  });

  it('stay as they are where there is nothing to take or to add', () => {
    const written = withDays({ [d3]: { note: 'Museum' } });

    expect(rest(1)).toEqual(nothingToDo);
    expect(rest(0, { trip: written })).toEqual(nothingToDo);
    expect(rest(0, { dayId: d1 })).toEqual(nothingToDo);
    expect(rest(1, { dayId: 'nobody' })).toEqual(gone);
  });

  it('get an empty day that is a loop with its first stop', () => {
    const trip = applied(TRIP_BODY, addLoopDay(TRIP_BODY, { dayId: d1, newDayId: N }));
    const loop = withDays({ [N]: { stops: [stop(X, 'Pass')] } }, trip);

    expect(outline(trip).slice(0, 3)).toEqual(['d1: a > W', `${N}:  > W`, 'd2: b c > C']);
    expect([dayKind(trip, N), dayKind(loop, N)]).toEqual(['rest', 'loop']);
    expect(addLoopDay(TRIP_BODY, { dayId: 'nobody', newDayId: N })).toEqual(gone);
  });
});

describe('a day moved', () => {
  const moved = (dayId, toIndex, trip = TRIP_BODY) =>
    order(applied(trip, moveDay(trip, { dayId, toIndex })));

  it.each([
    ['a loop before the rest day', d4, 2, ['d1', 'd2', 'd4', 'd3', 'd5', 'd6']],
    ['the rest day behind the loop', d3, 3, ['d1', 'd2', 'd4', 'd3', 'd5', 'd6']],
    ['the arrival with all its nights to the front', d2, 0, ['d2', 'd3', 'd4', 'd1', 'd5', 'd6']],
    ['the arrival with all its nights down', d2, 2, ['d1', 'd5', 'd2', 'd3', 'd4', 'd6']],
    ['the arrival with all its nights to the end', d2, 9, ['d1', 'd5', 'd6', 'd2', 'd3', 'd4']],
    ['a ride up before the nights it would fall into', d5, 3, ['d1', 'd5', 'd2', 'd3', 'd4', 'd6']],
    [
      'a ride down behind the nights it would fall into',
      d1,
      1,
      ['d2', 'd3', 'd4', 'd1', 'd5', 'd6'],
    ],
    ['a ride down by the nights', d1, 3, ['d2', 'd3', 'd4', 'd1', 'd5', 'd6']],
    ['the last ride one up', d6, 4, ['d1', 'd2', 'd3', 'd4', 'd6', 'd5']],
  ])('%s', (_name, dayId, toIndex, expected) => {
    expect(moved(dayId, toIndex)).toEqual(expected);
  });

  it('takes the nights in a row at a place without a hotel along too', () => {
    const inn = { end: { kind: 'place', name: 'Colmar', lat: 48.08, lon: 7.36 } };
    const trip = withDays({ [d2]: inn, [d3]: inn, [d4]: inn });

    expect(moved(d2, 0, trip)).toEqual(['d2', 'd3', 'd4', 'd1', 'd5', 'd6']);
  });

  it('changes no end', () => {
    expect(moveDay(TRIP_BODY, { dayId: d1, toIndex: 5 })).toMatchObject({ ends: [] });
  });

  it('is refused where it leaves its hotel, is gone or stays where it is', () => {
    const leaves = { refused: 'leavesRun' };

    expect(moveDay(TRIP_BODY, { dayId: d4, toIndex: 4 })).toEqual(leaves);
    expect(moveDay(TRIP_BODY, { dayId: d4, toIndex: 1 })).toEqual(leaves);
    expect(moveDay(TRIP_BODY, { dayId: d4, toIndex: 0 })).toEqual(leaves);
    expect(moveDay(TRIP_BODY, { dayId: 'nobody', toIndex: 0 })).toEqual(gone);
    expect(moveDay(TRIP_BODY, { dayId: d5, toIndex: 4 })).toEqual(nothingToDo);
  });

  it('goes anywhere while it is skipped, and with the nights it lies between', () => {
    const trip = withDays({ [d3]: { skipped: true } });

    expect(moved(d3, 5, trip)).toEqual(['d1', 'd2', 'd4', 'd5', 'd6', 'd3']);
    expect(moved(d2, 0, trip)).toEqual(['d2', 'd3', 'd4', 'd1', 'd5', 'd6']);
  });

  it('out of its hotel is ridden as a loop from where the day before ends', () => {
    const out = (toIndex, trip = TRIP_BODY) =>
      outline(applied(trip, moveDayOut(trip, { dayId: d4, toIndex, as: 'loop' })));
    const skipped = withDays({ [d5]: { skipped: true } });

    expect(out(4).slice(3, 5)).toEqual(['d5:  > T', 'd4: e > T']);
    expect(out(1).slice(0, 2)).toEqual(['d1: a > W', 'd4: e > W']);
    expect(out(0)[0]).toBe('d4: e > start');
    expect(out(4, skipped)[4]).toBe('d4: e > C');
  });

  it('out of its hotel is kept as ideas', () => {
    const trip = applied(TRIP_BODY, moveDayOut(TRIP_BODY, { dayId: d4, toIndex: 5, as: 'ideas' }));

    expect(order(trip)).toEqual(['d1', 'd2', 'd3', 'd5', 'd6']);
    expect(ideaNames(trip)).toEqual(['Grand Ballon']);
    expect(moveDayOut(TRIP_BODY, { dayId: 'nobody', toIndex: 0, as: 'loop' })).toEqual(gone);
  });

  it('leaves days another device has added behind their neighbours', () => {
    const operation = moveDay(TRIP_BODY, { dayId: d4, toIndex: 2 });
    const added = applied(TRIP_BODY, addLoopDay(TRIP_BODY, { dayId: d2, newDayId: N }));
    const first = { ...added, days: [added.days[4], ...added.days.toSpliced(4, 1)] };

    expect(order(applied(added, operation))).toEqual(['d1', 'd2', 'd4', N, 'd3', 'd5', 'd6']);
    expect(order(applied(first, operation))).toEqual([N, 'd1', 'd2', 'd4', 'd3', 'd5', 'd6']);
  });

  it('keeps its night where the hotel it was to end at is gone', () => {
    const operation = moveDayOut(TRIP_BODY, { dayId: d4, toIndex: 4, as: 'loop' });
    const without = applied(TRIP_BODY, removeDay(TRIP_BODY, { dayId: d5 }));
    const trip = { ...without, stays: without.stays.filter(({ id }) => id !== T) };

    expect(outline(applied(trip, operation))[3]).toBe('d4: e > C');
  });
});

describe('a day split in two', () => {
  const split = (dayId, at, trip = TRIP_BODY) =>
    splitDay(trip, { dayId, at, newDayId: N, newStayId: X });

  it('at a stop, which becomes the night', () => {
    const trip = applied(TRIP_BODY, split(d2, { stopId: b }));
    const { name, lat, lon } = TRIP_BODY.days[1].stops[0];

    expect(outline(trip).slice(1, 3)).toEqual([`d2:  > ${X}`, `${N}: c > C`]);
    expect(trip.stays.at(-1)).toEqual({
      id: X,
      name,
      address: '',
      lat,
      lon,
      note: '',
      status: 'idea',
    });
    expect(dayDates(trip).get(d6)).toBe(addDays('2027-06-08', 1));
    expect(stayStates(trip)[1]).toBe('C booked');
  });

  it('at a hotel, with what was found of it', () => {
    const inn = { name: 'Inn', lat: 48.5, lon: 7.4, detail: 'Pass Road 3', phone: '+33 1' };
    const trip = applied(TRIP_BODY, split(d2, { beforeId: c, place: inn }));

    expect(trip.stays.at(-1)).toMatchObject({
      name: 'Inn',
      address: 'Pass Road 3',
      phone: '+33 1',
    });
  });

  it('at a place between two stops, or behind the last one', () => {
    const place = { name: 'Inn', lat: 48.5, lon: 7.4 };
    const between = applied(TRIP_BODY, split(d2, { beforeId: c, place }));
    const behind = applied(TRIP_BODY, split(d2, { place }));

    expect(outline(between).slice(1, 3)).toEqual([`d2: b > ${X}`, `${N}: c > C`]);
    expect(between.stays.at(-1)).toMatchObject(place);
    expect(outline(behind).slice(1, 3)).toEqual([`d2: b c > ${X}`, `${N}:  > C`]);
  });

  it('with a night still open', () => {
    const trip = applied(TRIP_BODY, split(d2, { beforeId: b }));

    expect(split(d2, {})).toMatchObject({ movedStopIds: [], nightStopId: '' });

    expect(outline(trip).slice(1, 3)).toEqual(['d2:  > open', `${N}: b c > C`]);
    expect(trip.stays).toEqual(TRIP_BODY.stays);
  });

  it('hands on what holds for both halves', () => {
    const shared = {
      ...{ breakMinutes: 5, curvy: true, transfer: true, optional: true, skipped: true },
      avoid: [{ lat: 48.2, lon: 7.1 }],
      avoidTolls: true,
      avoidFerries: true,
    };
    const own = { departMinute: 400, motorwayKm: 3, title: 'Up', note: 'Go', planB };
    const trip = withDays({ [d2]: { ...shared, ...own } });
    const [first, second] = applied(trip, split(d2, { stopId: c }, trip)).days.slice(1);

    expect(first).toEqual({
      ...trip.days[1],
      stops: [TRIP_BODY.days[1].stops[0]],
      end: nightAt(X),
    });
    expect(second).toEqual({ id: N, title: '', note: '', stops: [], end: nightAt(C), ...shared });
  });

  it('is refused where the day or the stop is gone', () => {
    const operation = split(d2, { stopId: b });
    const { stay, ...withoutStay } = operation;

    expect(split(d2, { stopId: a })).toEqual(gone);
    expect(split(d2, { beforeId: a })).toEqual(gone);
    expect(split('nobody', {})).toEqual(gone);
    expect(stay.id).toBe(X);
    expectSkipped(TRIP_BODY, { ...operation, dayId: 'nobody' });
    expectSkipped(TRIP_BODY, withoutStay);
  });
});

describe('two days joined', () => {
  it('add up, and the night between is no longer needed', () => {
    const trip = withDays({
      [d1]: { note: 'Early', departMinute: 400 },
      [d2]: { note: 'Late', title: 'Down', departMinute: 600, planB },
    });
    const joined = applied(trip, joinDays(trip, { dayId: d1 }));

    expect(outline(joined).slice(0, 2)).toEqual(['d1: a b c > C', 'd3:  > C']);
    expect(joined.days[0]).toMatchObject({ title: 'Down', note: 'Early\nLate', departMinute: 400 });
    expect('planB' in joined.days[0]).toBe(false);
    expect(ideaNames(joined)).toEqual(['Abbey']);
    expect(stayStates(joined)[0]).toBe('W toCancel');
  });

  it('go round the closed roads of both', () => {
    const [here, there, both] = [48.1, 48.2, 48.3].map((lat) => ({ lat, lon: 7 }));
    const joined = (first, second) => {
      const trip = withDays({ [d1]: first, [d2]: second });
      const operation = joinDays(trip, { dayId: d1 });
      return 'refused' in operation ? operation : applied(trip, operation).days[0].avoid;
    };

    expect(joined({ avoid: [here, both] }, { avoid: [both, there] })).toEqual([here, both, there]);
    expect(joined({}, { avoid: [there] })).toEqual([there]);
    expect(joined({ avoid: [here] }, {})).toEqual([here]);
    expect(joined({}, {})).toBeUndefined();
    const many = [1, 2, 3].map((lat) => ({ lat, lon: 7 }));
    const east = many.map(({ lat }) => ({ lat, lon: 8 }));
    expect(joined({ avoid: many }, { avoid: east })).toEqual({ refused: 'tooManyAvoided' });
  });

  it('keep the title of the first, and only its night becomes an alternative', () => {
    const trip = withDays({
      [d5]: { title: 'One', note: ' ' },
      [d6]: { title: 'Two', note: 'Late', end: nightAt(W) },
    });
    const joined = applied(trip, joinDays(trip, { dayId: d5 }));

    expect(dayOf(joined, d5)).toMatchObject({ title: 'One', note: 'Late' });
    expect(joined.ideas).toEqual([]);
    expect(stayStates(joined)).toEqual(['W booked', 'C booked', 'T idea for W']);
  });

  it('are refused without a next day, and where another one has come between', () => {
    const operation = joinDays(TRIP_BODY, { dayId: d1 });
    const between = applied(TRIP_BODY, addLoopDay(TRIP_BODY, { dayId: d1, newDayId: N }));

    expect(joinDays(TRIP_BODY, { dayId: d6 })).toEqual({ refused: 'notNeighbours' });
    expect(joinDays(TRIP_BODY, { dayId: 'nobody' })).toEqual(gone);
    expectSkipped(between, operation);
    expectSkipped(TRIP_BODY, { ...operation, dayId: 'nobody' });
    expectSkipped(TRIP_BODY, { ...operation, dayId: 'nobody', nextDayId: 'nobody either' });
    expectSkipped(withDays({ [d1]: { skipped: true } }), operation);
  });

  it('go over a day that is skipped', () => {
    const trip = withDays({ [d2]: { skipped: true } });

    expect(outline(applied(trip, joinDays(trip, { dayId: d1 }))).slice(0, 2)).toEqual([
      'd1: a > C',
      'd2: b c > C',
    ]);
  });
});

describe('days inserted', () => {
  const day = (id, changes = {}) => ({
    id,
    title: '',
    note: '',
    stops: [],
    end: nightAt(C),
    ...changes,
  });
  const operation = { kind: 'insertDays', afterDayId: d1, days: [day(N)], stays: [] };

  it('go first, or behind their day with stays of their own', () => {
    const inn = { ...TRIP_BODY.stays[2], id: X };
    const days = [day(N, { end: nightAt(X) })];

    expect(order(applied(TRIP_BODY, { ...operation, afterDayId: '' }))[0]).toBe(N);
    expect(outline(applied(TRIP_BODY, { ...operation, days, stays: [inn] }))[1]).toBe(
      `${N}:  > ${X}`,
    );
    expectSkipped(TRIP_BODY, { ...operation, days });
    expectSkipped(TRIP_BODY, { ...operation, afterDayId: 'nobody' });
  });

  it('bring no stop that the trip has already', () => {
    const stops = [stop(e, 'Twice'), stop(X, 'Pass')];
    const days = [day(N, { stops, planB: { stops: [stop(a, 'Twice'), stop(Y, 'Abbey')] } })];
    const added = applied(TRIP_BODY, { ...operation, days }).days[1];

    expect(added.stops).toEqual([stop(X, 'Pass')]);
    expect(added.planB.stops).toEqual([stop(Y, 'Abbey')]);
  });
});

it('one more day goes behind all others, with its night still open', () => {
  expect(applied(TRIP_BODY, addDay(TRIP_BODY, { newDayId: N })).days.at(-1)).toEqual({
    ...{ id: N, title: '', note: '', stops: [], end: { kind: 'open' } },
  });
});
