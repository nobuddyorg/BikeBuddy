import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import * as blocks from '../src/lib/tripBlocks.js';
import * as changes from '../src/lib/tripChanges.js';
import { copyTrip, duplicateDay } from '../src/lib/tripCopies.js';
import { remember, undoStep } from '../src/lib/tripHistory.js';
import { applyOperations, tripBody } from '../src/lib/tripOperations.js';
import { reverseTrip } from '../src/lib/tripTurning.js';
import { broken, idMaker } from './trips.setup.js';
import { STAY_IDS, TRIP_BODY, TRIP_ID, fullTripBody, tripDocument } from './trips.js';

const newId = idMaker();
const place = (name, number) => ({
  name: `${name} ${number}`,
  lat: 40 + (number % 90) / 10,
  lon: 5 + (number % 70) / 10,
});
const stopNamed = (name, number) => ({ id: newId(), ...place(name, number) });
const at = (items, number) => items[number % items.length];
const every = (trip, field) => trip.days.flatMap((day) => day[field] ?? []);
const idOf = (items, number) => at(items, number)?.id ?? 'nobody';

const TOUR_IDS = Array.from({ length: 7 }, () => newId());

/** The example with something of everything a day, a stay or an idea can have. */
const RICH = {
  ...TRIP_BODY,
  days: TRIP_BODY.days
    .with(1, {
      ...TRIP_BODY.days[1],
      ...{ note: 'Fill up', motorwayKm: 5, motorwayAt: 'end' },
      planB: { stops: [stopNamed('Abbey', 1)], curvy: true },
    })
    .with(2, { ...TRIP_BODY.days[2], note: 'Museum' }),
  stays: [
    ...TRIP_BODY.stays,
    ...[
      { ...TRIP_BODY.stays[2], ...place('Inn', 2), id: newId(), alternativeTo: STAY_IDS.T },
      { ...TRIP_BODY.stays[1], ...place('Ferry', 3), id: newId(), wakeUpAt: place('Harbour', 4) },
    ],
  ],
  ideas: [
    { id: newId(), note: 'Closed on Mondays', ...place('Viewpoint', 5) },
    { id: newId(), name: 'Buy oil', note: '' },
  ],
};

// Each reads the trip and three numbers. Those in KEEPING must not lose anything the rider has.
const KEEPING = {
  setStartDate: (trip, [a]) =>
    changes.setStartDate(trip, { date: at(['2027-06-04', '2027-12-31', ''], a) }),
  setStart: (trip, [a]) => changes.setStart(trip, { start: place('Start', a) }),
  insertStop: (trip, [a, b]) =>
    changes.insertStop(trip, {
      ...{ dayId: idOf(trip.days, a), stop: stopNamed('Stop', b), index: b % 4 },
    }),
  moveStop: (trip, [a, b, c]) =>
    changes.moveStop(trip, {
      ...{ stopId: idOf(every(trip, 'stops'), a), toDayId: idOf(trip.days, b), index: c % 4 },
    }),
  stopToIdeas: (trip, [a]) => changes.stopToIdeas(trip, { stopId: idOf(every(trip, 'stops'), a) }),
  ideaToStop: (trip, [a, b, c]) =>
    changes.ideaToStop(trip, {
      ...{ ideaId: idOf(trip.ideas, a), dayId: idOf(trip.days, b), index: c % 4 },
    }),
  addIdea: (trip, [a]) => changes.addIdea(trip, { idea: { ...stopNamed('Idea', a), note: '' } }),
  addStay: (trip, [a, b]) =>
    changes.addStay(trip, {
      stay: { ...TRIP_BODY.stays[2], ...stopNamed('Hut', a), alternativeTo: idOf(trip.stays, b) },
    }),
  setNight: (trip, [a, b, c]) =>
    changes.setNight(trip, {
      dayId: idOf(trip.days, a),
      stay: b % 2 ? at(trip.stays, b) : { ...TRIP_BODY.stays[2], ...stopNamed('Hotel', b) },
      scope: at(['run', 'one'], c),
    }),
  setEnd: (trip, [a, b, c]) =>
    changes.setEnd(trip, {
      dayId: idOf(trip.days, a),
      end: at([{ kind: 'open' }, { kind: 'start' }, { kind: 'place', ...place('Camp', c) }], b),
      scope: at(['run', 'one'], c),
    }),
  chooseAlternative: (trip, [a]) =>
    changes.chooseAlternative(trip, { stayId: idOf(trip.stays, a) }),
  setDaySettings: (trip, [a, b, c]) =>
    blocks.setDaySettings(trip, {
      dayId: idOf(trip.days, a),
      settings: at(
        [
          { motorwayKm: c % 30, motorwayAt: at(['start', 'end', 'both'], c) },
          { curvy: c % 2 === 0, transfer: c % 3 === 0 },
          { avoid: c % 2 ? [] : [{ lat: 48, lon: 7 }] },
          { departMinute: undefined, breakMinutes: c % 60 },
        ],
        b,
      ),
    }),
  skipDay: (trip, [a]) => blocks.skipDay(trip, { dayId: idOf(trip.days, a) }),
  restoreDay: (trip, [a]) => blocks.restoreDay(trip, { dayId: idOf(trip.days, a) }),
  removeDay: (trip, [a]) => blocks.removeDay(trip, { dayId: idOf(trip.days, a) }),
  swapPlanB: (trip, [a]) => blocks.swapPlanB(trip, { dayId: idOf(trip.days, a) }),
  setPlanB: (trip, [a, b]) =>
    blocks.setPlanB(trip, {
      dayId: idOf(trip.days, a),
      planB: b % 2 ? undefined : { stops: [stopNamed('Rain', b)] },
    }),
  reverseDay: (trip, [a]) => blocks.reverseDay(trip, { dayId: idOf(trip.days, a) }),
  setRestDays: (trip, [a, b]) =>
    blocks.setRestDays(trip, { dayId: idOf(trip.days, a), count: b % 4, newId }),
  moveDay: (trip, [a, b]) =>
    blocks.moveDay(trip, { dayId: idOf(trip.days, a), toIndex: b % (trip.days.length + 1) }),
  moveDayOut: (trip, [a, b, c]) =>
    blocks.moveDayOut(trip, {
      ...{ dayId: idOf(trip.days, a), toIndex: b % trip.days.length, as: at(['loop', 'ideas'], c) },
    }),
  splitDay: (trip, [a, b, c]) => {
    const day = at(trip.days, a);
    const id = idOf([...day.stops, { id: '' }], b);
    const ways = [
      { beforeId: id },
      { beforeId: id, place: place('Halfway', c) },
      id ? { stopId: id } : {},
    ];
    return blocks.splitDay(trip, {
      ...{ dayId: day.id, at: at(ways, c), newDayId: newId(), newStayId: newId() },
    });
  },
  joinDays: (trip, [a]) => blocks.joinDays(trip, { dayId: idOf(trip.days, a) }),
  duplicateDay: (trip, [a]) => duplicateDay(trip, { dayId: idOf(trip.days, a), newId }),
  reverseTrip,
  tickStop: (trip, [a]) => changes.tickStop(trip, { stopId: idOf(every(trip, 'stops'), a) }),
  untickStop: (trip, [a]) => changes.untickStop(trip, { stopId: idOf(every(trip, 'stops'), a) }),
  skipStops: (trip, [a, b]) => {
    const { id, stops } = at(trip.days, a);
    return changes.skipStops(trip, {
      dayId: id,
      stopIds: stops.slice(b % 3).map((stop) => stop.id),
    });
  },
  putStopsBack: (trip, [a, b]) => {
    const { id, skippedStops = [] } = at(trip.days, a);
    return changes.putStopsBack(trip, { dayId: id, stopIds: skippedStops.slice(b % 2) });
  },
  addTours: (trip, [a, b]) =>
    changes.addTours(trip, { dayId: idOf(trip.days, a), tourIds: [at(TOUR_IDS, b)] }),
  removeTours: (trip, [a]) => changes.removeTours(trip, { tourIds: [at(TOUR_IDS, a)] }),
  addNote: (trip, [a, b]) =>
    changes.addNote(trip, { dayId: idOf(trip.days, a), text: `Fuel ${b % 5}` }),
  endTrip: (trip, [a]) => changes.endTrip(trip, { dayId: idOf(trip.days, a) }),
};
const TAKING = {
  moveStay: (trip, [a, b]) =>
    changes.editStay(trip, {
      ...{ stayId: idOf(trip.stays, a), changes: place('Moved', b), newStayId: newId() },
    }),
  removeStop: (trip, [a]) => changes.removeStop(trip, { stopId: idOf(every(trip, 'stops'), a) }),
  removeIdea: (trip, [a]) => changes.removeIdea(trip, { ideaId: idOf(trip.ideas, a) }),
  removeStay: (trip, [a]) => changes.removeStay(trip, { stayId: idOf(trip.stays, a) }),
};
const ACTIONS = { ...KEEPING, ...TAKING };

const number = fc.nat({ max: 200 });
const choice = (actions) =>
  fc.tuple(fc.constantFrom(...Object.keys(actions)), fc.tuple(number, number, number));
const choices = (actions) => fc.array(choice(actions), { minLength: 1, maxLength: 12 });
const start = fc.oneof(
  { weight: 4, arbitrary: fc.constant(RICH) },
  { weight: 2, arbitrary: fc.constant(TRIP_BODY) },
  { weight: 1, arbitrary: fc.constant(fullTripBody()) },
);
// Each run is a whole afternoon of planning.
const RUNS = { numRuns: 60 };

/** Makes each choice on the trip the ones before have left; answers the operations it took. */
function carriedOut(trip, chosen, look = () => {}) {
  const operations = [];
  let current = trip;
  for (const [name, numbers] of chosen) {
    const operation = ACTIONS[name](current, numbers);
    if ('refused' in operation) continue;
    const { document, skipped } = applyOperations(current, [operation]);
    look({ before: current, after: document, operation, skipped, name });
    operations.push(operation);
    current = document;
  }
  return { trip: current, operations };
}
const whatIsWritten = (trip) => [
  ...[...every(trip, 'stops'), ...every(trip, 'planB').flatMap(({ stops }) => stops)],
  ...[...trip.ideas, ...trip.stays, ...trip.days],
];
/** The names and notes of everything the rider has put into the trip. */
const treasures = (trip) =>
  whatIsWritten(trip).flatMap(({ name = '', note = '' }) => [name, ...note.split('\n')]);

describe('whatever the rider does', () => {
  it('what a builder answers is possible, and the API takes what comes of it', () => {
    fc.assert(
      fc.property(start, choices(ACTIONS), (trip, chosen) => {
        carriedOut(trip, chosen, ({ after, skipped, name }) => {
          expect(skipped).toEqual([]);
          expect({ name, broken: broken(after) }).toEqual({ name, broken: [] });
        });
      }),
      RUNS,
    );
  });

  it('nothing gets lost that was not taken away', () => {
    fc.assert(
      fc.property(start, choices(KEEPING), (trip, chosen) => {
        carriedOut(trip, chosen, ({ before, after, name }) => {
          const kept = treasures(after).join('\n');
          expect([name, ...treasures(before).filter((text) => !kept.includes(text))]).toEqual([
            name,
          ]);
        });
      }),
      RUNS,
    );
  });

  it('twice is the same as once', () => {
    fc.assert(
      fc.property(start, choices(ACTIONS), (trip, chosen) => {
        carriedOut(trip, chosen, ({ after, operation }) => {
          expect(applyOperations(after, [operation])).toEqual({ document: after, skipped: [] });
        });
      }),
      RUNS,
    );
  });

  it('it can be taken back', () => {
    fc.assert(
      fc.property(choices(ACTIONS), (chosen) => {
        const loaded = tripDocument(RICH);
        let history = [];
        const { trip } = carriedOut(loaded, chosen, ({ before, name }) => {
          history = remember(history, { before, label: name, group: '', atMs: 0 });
        });
        let current = trip;
        while (history.length > 0) {
          const undone = undoStep(history, { document: current });
          current = applyOperations(current, [undone.operation]).document;
          ({ history } = undone);
        }
        expect(current).toEqual(loaded);
      }),
      RUNS,
    );
  });
});

describe('two devices', () => {
  it('bring together a trip the API takes, in either order', () => {
    fc.assert(
      fc.property(start, choices(ACTIONS), choices(ACTIONS), (trip, here, there) => {
        const [one, other] = [here, there].map((chosen) => carriedOut(trip, chosen));

        expect(broken(applyOperations(one.trip, other.operations).document)).toEqual([]);
        expect(broken(applyOperations(other.trip, one.operations).document)).toEqual([]);
      }),
      RUNS,
    );
  });

  it('may both have saved the same: applied to what they made, it adds nothing twice', () => {
    fc.assert(
      fc.property(start, choices(ACTIONS), (trip, chosen) => {
        const made = carriedOut(trip, chosen);

        expect(broken(applyOperations(made.trip, made.operations).document)).toEqual([]);
      }),
      RUNS,
    );
  });
});

/** The hotel of each night by where it is: nothing tells apart one that was entered twice. */
const nights = (trip) =>
  trip.days.map(({ end }) => {
    if (end.kind !== 'stay') return end;
    const { name, lat, lon } = trip.stays.find(({ id }) => id === end.stayId);
    return { name, lat, lon };
  });
const withoutEnds = (trip) => ({ ...trip, days: trip.days.map((day) => ({ ...day, end: {} })) });

describe('a trip turned round', () => {
  it('twice is as it was, whatever has been done to it', () => {
    fc.assert(
      fc.property(start, choices(ACTIONS), (trip, chosen) => {
        const { trip: before } = carriedOut(trip, chosen);
        const operation = reverseTrip(before);
        fc.pre(!('refused' in operation));
        const once = applyOperations(before, [operation]).document;
        const twice = applyOperations(once, [reverseTrip(once)]).document;

        expect(withoutEnds(twice)).toEqual(withoutEnds(before));
        expect(nights(twice)).toEqual(nights(before));
      }),
      RUNS,
    );
  });
});

describe('a copy', () => {
  it('is a trip the API takes', () => {
    fc.assert(
      fc.property(start, choices(ACTIONS), (trip, chosen) => {
        const copy = copyTrip(carriedOut(trip, chosen).trip, { id: TRIP_ID, name: 'Copy', newId });

        expect(broken(tripBody(copy))).toEqual([]);
      }),
      RUNS,
    );
  });
});
