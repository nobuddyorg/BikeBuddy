import { describe, it, expect } from 'vitest';
import {
  addIdea,
  addStay,
  changeStop,
  describeTrip,
  insertStop,
  rename,
  setCalendarSequence,
  setDefaults,
  setStart,
  setStartDate,
} from '../src/lib/tripChanges.js';
import { setDaySettings } from '../src/lib/tripBlocks.js';
import { applyOperations, newTrip, proposed, tripBody } from '../src/lib/tripOperations.js';
import { dayDates, dayKind } from '../src/lib/tripDays.js';
import { applied, broken, expectSkipped } from './trips.setup.js';
import {
  DAY_IDS,
  STAY_IDS,
  STOP_IDS,
  TRIP_BODY,
  TRIP_HELPERS,
  TRIP_ID,
  fullTripBody,
  tripDocument,
} from './trips.js';

const { d1, d2, d6 } = DAY_IDS;
const START = { name: 'Mainz', lat: 50, lon: 8.27 };
const IDEA = { id: '00000009-0000-4000-8000-000000000001', name: 'Museum', note: '' };
const nothingToDo = { refused: 'nothingToDo' };

describe('a new trip', () => {
  it('has one day that ends nowhere yet', () => {
    const trip = newTrip({
      id: TRIP_ID,
      name: 'Vosges',
      start: START,
      startDate: '2027-06-03',
      firstDayId: d1,
    });

    expect(trip).toEqual({
      id: TRIP_ID,
      kind: 'trip',
      name: 'Vosges',
      description: '',
      startDate: '2027-06-03',
      start: START,
      defaults: {
        departMinute: 540,
        breakMinutes: 20,
        motorwayKm: 20,
        curvy: false,
        longDayHours: 7,
      },
      days: [{ id: d1, title: '', note: '', stops: [], end: { kind: 'open' } }],
      stays: [],
      ideas: [],
      calendarSequence: 0,
    });
    expect(dayKind(trip, d1)).toBe('open');
    expect(broken(tripBody(trip))).toEqual([]);
  });

  it('needs no date', () => {
    const undated = newTrip({
      id: TRIP_ID,
      name: 'Vosges',
      start: START,
      startDate: '',
      firstDayId: d1,
    });

    expect('startDate' in undated).toBe(false);
  });
});

it('is sent without what the API keeps itself', () => {
  expect(tripBody(tripDocument())).toEqual(TRIP_BODY);
  expect(tripBody(tripDocument(TRIP_HELPERS))).toEqual({ ...TRIP_BODY, ...TRIP_HELPERS });
});

describe('the trip itself', () => {
  it('takes another name, but not none', () => {
    expect(applied(TRIP_BODY, rename(TRIP_BODY, { name: 'Alps' })).name).toBe('Alps');
    expect(rename(TRIP_BODY, { name: ' ' })).toEqual({ refused: 'noName' });
    expect(rename(TRIP_BODY, { name: TRIP_BODY.name })).toEqual(nothingToDo);
    expectSkipped(TRIP_BODY, { kind: 'rename', name: '' });
  });

  it('takes a description', () => {
    const operation = describeTrip(TRIP_BODY, { description: 'By the lakes' });

    expect(applied(TRIP_BODY, operation).description).toBe('By the lakes');
  });

  it('starts a day later, and all its days with it', () => {
    const later = applied(TRIP_BODY, setStartDate(TRIP_BODY, { date: '2027-06-04' }));

    expect(dayDates(later).get(d6)).toBe('2027-06-09');
    expect('startDate' in applied(TRIP_BODY, setStartDate(TRIP_BODY, { date: '' }))).toBe(false);
    expect(setStartDate(TRIP_BODY, { date: TRIP_BODY.startDate })).toEqual(nothingToDo);
  });

  it('starts elsewhere', () => {
    expect(applied(TRIP_BODY, setStart(TRIP_BODY, { start: START })).start).toEqual(START);
  });

  it('changes only the defaults it names', () => {
    const operation = setDefaults(TRIP_BODY, { defaults: { curvy: true } });

    expect(operation).toEqual({ kind: 'setDefaults', defaults: { curvy: true } });
    expect(applied(TRIP_BODY, operation).defaults).toEqual({ ...TRIP_BODY.defaults, curvy: true });
    expect(setDefaults(TRIP_BODY, { defaults: { curvy: false } })).toEqual(nothingToDo);
  });

  it('takes a default that need not be there, and forgets it', () => {
    const set = setDefaults(TRIP_BODY, { defaults: { fuelRangeKm: 280 } });
    const ranged = applied(TRIP_BODY, set);

    expect(ranged.defaults.fuelRangeKm).toBe(280);
    expect(applied(ranged, setDefaults(ranged, { unset: ['fuelRangeKm'] })).defaults).toStrictEqual(
      TRIP_BODY.defaults,
    );
  });

  it('never goes back in the calendar', () => {
    const trip = applied(TRIP_BODY, setCalendarSequence(TRIP_BODY, { calendarSequence: 4 }));

    expect(trip.calendarSequence).toBe(4);
    expect(setCalendarSequence(trip, { calendarSequence: 3 })).toEqual(nothingToDo);
  });
});

describe('where a trip is listed', () => {
  const [first, ...others] = TRIP_BODY.days;
  const ridden = { ...TRIP_BODY, days: [{ ...first, tourIds: ['a'] }, ...others] };
  const chooseCover = (tourId) => ({ kind: 'chooseCover', tourId, imageId: 'p' });

  it('may be the archive, and no longer', () => {
    const archived = applied(TRIP_BODY, { kind: 'archive', archived: true });

    expect(tripBody(archived).archived).toBe(true);
    expect(tripBody(applied(archived, { kind: 'archive', archived: false })).archived).toBe(false);
  });

  it('has a photo of one of its rides', () => {
    const chosen = applied(ridden, chooseCover('a'));

    expect(tripBody(chosen).cover).toEqual({ tourId: 'a', imageId: 'p' });
    expectSkipped(ridden, chooseCover('b'));
  });

  it('stays as it is when a change of the trip is taken back', () => {
    const listed = { cover: { tourId: 'a', imageId: 'p' }, archived: true };
    const restore = (trip) => ({ kind: 'restore', trip, loadedRevision: 12 });
    const restored = (document, trip) =>
      applyOperations(tripDocument(document), [restore({ ...TRIP_BODY, ...trip })]).document;

    expect(restored({ name: 'Alps', ...listed }, {})).toEqual(tripDocument(listed));
    expect(restored({ name: 'Alps' }, listed)).toEqual(tripDocument());
  });
});

describe('several operations', () => {
  it('leave out what is no longer possible, and keep what the document holds besides', () => {
    const gone = { kind: 'changeStop', stopId: 'nobody', changes: { visitMinutes: 5 } };
    const document = tripDocument();

    expect(applyOperations(document, [gone, { kind: 'rename', name: 'Alps' }])).toEqual({
      document: { ...document, name: 'Alps' },
      skipped: [gone],
    });
  });

  it('add no days at all once the hotel of one of them is gone', () => {
    const [first, second] = TRIP_BODY.days;
    const end = { kind: 'stay', stayId: 'gone' };
    const days = [first, { ...second, end }].map((day, index) => ({ ...day, id: `new-${index}` }));

    expectSkipped(TRIP_BODY, { kind: 'insertDays', afterDayId: d6, days, stays: [] });
  });

  it('do nothing to the trip they are given', () => {
    const before = structuredClone(TRIP_BODY);
    applied(TRIP_BODY, changeStop(TRIP_BODY, { stopId: STOP_IDS.a, changes: { visitMinutes: 5 } }));

    expect(TRIP_BODY).toEqual(before);
  });
});

describe('taking back', () => {
  const restore = (changes = {}) => ({
    kind: 'restore',
    trip: { ...TRIP_BODY, ...changes },
    loadedRevision: 12,
  });

  it('gives the trip as it was, with what the API keeps', () => {
    const { startDate, ...undated } = TRIP_BODY;
    const changed = tripDocument({ name: 'Alps', days: TRIP_BODY.days.slice(0, 1) });
    const undatedAgain = applyOperations(changed, [{ ...restore(), trip: undated }]);

    expect(applyOperations(changed, [restore()]).document).toEqual(tripDocument());
    expect(startDate).toBeDefined();
    expect('startDate' in undatedAgain.document).toBe(false);
  });

  it('does not lower the number a calendar has seen', () => {
    const exported = tripDocument({ calendarSequence: 3 });
    const kept = (operation) => applyOperations(exported, [operation]).document.calendarSequence;

    expect(kept(restore())).toBe(3);
    expect(kept(restore({ calendarSequence: 5 }))).toBe(5);
  });

  it('says of what was not there yet that it is empty, or the API would keep it', () => {
    const document = tripDocument(TRIP_HELPERS);

    expect(applyOperations(document, [restore()]).document).toEqual(
      tripDocument({ list: [], costs: { lines: [] }, papers: [] }),
    );
    expect(applyOperations(tripDocument({ list: [] }), [restore()]).document).toEqual(
      tripDocument({ list: [] }),
    );
    expect(
      applyOperations(document, [restore({ papers: TRIP_HELPERS.papers })]).document.papers,
    ).toEqual(TRIP_HELPERS.papers);
  });

  it('is skipped once another device has changed the trip', () => {
    expectSkipped(tripDocument({ revision: 13 }), restore());
  });
});

describe('the limits', () => {
  const full = fullTripBody();
  const note = (length) => 'x'.repeat(length);
  const day = (trip, index, changes) => ({
    ...trip,
    days: trip.days.with(index, { ...trip.days[index], ...changes }),
  });
  const position = (count) => Array.from({ length: count }, (_, index) => ({ lat: index, lon: 1 }));

  it('refuse the ninth stop', () => {
    const stop = { id: IDEA.id, name: '', lat: 1, lon: 1 };
    const place = { dayId: full.days[0].id, stop, index: 0 };
    const roomy = day(full, 0, { stops: full.days[0].stops.slice(1) });

    expect(insertStop(full, place)).toEqual({ refused: 'tooManyStops' });
    expect(applied(roomy, insertStop(roomy, place)).days[0].stops).toHaveLength(8);
  });

  it('refuse the ninth stop of a plan B too', () => {
    const { stops } = day(full, 0, {}).days[0];
    const nine = [...stops, { id: IDEA.id, name: '', lat: 1, lon: 1 }];
    const operation = { kind: 'setDayVariants', dayId: d1, plan: { stops: [] } };

    expect(proposed(TRIP_BODY, { ...operation, planB: { stops: nine } })).toEqual({
      refused: 'tooManyStops',
    });
    applied(TRIP_BODY, { ...operation, planB: { stops } });
  });

  it('refuse the 61st idea and the 61st stay', () => {
    const stay = { ...full.stays[0], id: IDEA.id };
    const roomy = { ...full, ideas: full.ideas.slice(1), stays: full.stays.slice(0, -1) };

    expect(addIdea(full, { idea: IDEA })).toEqual({ refused: 'tooManyIdeas' });
    expect(addStay(full, { stay })).toEqual({ refused: 'tooManyStays' });
    expect(applied(roomy, addIdea(roomy, { idea: IDEA })).ideas).toHaveLength(60);
    expect(applied(roomy, addStay(roomy, { stay })).stays).toHaveLength(60);
  });

  it('refuse the 32nd day with a route and the 43rd day', () => {
    const empty = (count) =>
      Array.from({ length: count }, (_, index) => ({
        id: `0000000a-0000-4000-8000-${String(index).padStart(12, '0')}`,
        title: '',
        note: '',
        stops: [],
        end: { kind: 'start' },
      }));
    const added = (days) =>
      proposed(full, { kind: 'insertDays', afterDayId: full.days.at(-1).id, days, stays: [] });
    const elsewhere = { kind: 'place', ...START };

    expect(applied(full, added(empty(11))).days).toHaveLength(42);
    expect(added(empty(12))).toEqual({ refused: 'tooManyDays' });
    expect(added([{ ...empty(1)[0], end: elsewhere }])).toEqual({ refused: 'tooManyDays' });
  });

  it('refuse the sixth closed point, also of a plan B', () => {
    const closed = (count) =>
      proposed(TRIP_BODY, { kind: 'changeDay', dayId: d2, changes: { avoid: position(count) } });
    const planB = { stops: [], avoid: position(6) };

    applied(TRIP_BODY, closed(5));
    expect(closed(6)).toEqual({ refused: 'tooManyAvoided' });
    expect(proposed(TRIP_BODY, { kind: 'changeDay', dayId: d2, changes: { planB } })).toEqual({
      refused: 'tooManyAvoided',
    });
  });

  it('refuse a note longer than 2,000, wherever it is', () => {
    const { C } = STAY_IDS;
    const change = (length) => ({ changes: { note: note(length) } });

    applied(TRIP_BODY, setDaySettings(TRIP_BODY, { dayId: d1, settings: { note: note(2000) } }));
    expect(setDaySettings(TRIP_BODY, { dayId: d1, settings: { note: note(2001) } })).toEqual({
      refused: 'noteTooLong',
    });
    expect(proposed(TRIP_BODY, { kind: 'changeStay', stayId: C, ...change(2001) })).toEqual({
      refused: 'noteTooLong',
    });
    expect(addIdea(TRIP_BODY, { idea: { ...IDEA, note: note(2001) } })).toEqual({
      refused: 'noteTooLong',
    });
  });

  it('refuse an idea without a name', () => {
    expect(addIdea(TRIP_BODY, { idea: { ...IDEA, name: ' ' } })).toEqual({ refused: 'noName' });
  });

  it('refuse more than 100,000 characters of text, whatever they are of', () => {
    const filled = {
      ...TRIP_BODY,
      ...{ name: 'n', description: '', start: { ...START, name: '' }, stays: [] },
      days: [{ ...TRIP_BODY.days[0], title: '', stops: [], end: { kind: 'start' } }],
      ideas: Array.from({ length: 49 }, (_, index) => ({
        id: `0000000b-0000-4000-8000-${String(index).padStart(12, '0')}`,
        name: 'i',
        note: note(2000),
      })),
    };
    const left = 100_000 - 49 * 2001 - 1;
    const texts = (title, day_) =>
      setDaySettings(filled, { dayId: d1, settings: { title, note: day_ } });
    const stay = { ...TRIP_BODY.stays[0], id: IDEA.id, name: '', address: '', note: '' };
    delete stay.phone;
    delete stay.website;
    const withStay = (changes) => {
      const trip = applyOperations(filled, [texts('', note(left - 1))]).document;
      return addStay(trip, { stay: { ...stay, ...changes } });
    };

    applied(filled, texts('', note(left)));
    applied(filled, texts('t', note(left - 1)));
    expect(texts('t', note(left))).toEqual({ refused: 'tooMuchText' });
    expect(describeTrip(filled, { description: note(left + 1) })).toEqual({
      refused: 'tooMuchText',
    });
    for (const field of ['name', 'address', 'note', 'phone', 'website']) {
      expect(withStay({ [field]: 'x' })).not.toHaveProperty('refused');
      expect(withStay({ [field]: 'xx' })).toEqual({ refused: 'tooMuchText' });
    }
  });

  it('count what is written in the list, the costs and the papers', () => {
    const NOTES = 50;
    const texts = { list: 9, costs: 5, papers: 25 };
    const helpers = {
      list: [{ id: 'l', text: 'Tools', group: 'Bike' }],
      costs: { lines: [{ id: 'c', name: 'Ferry' }] },
      papers: [{ id: 'p', name: 'Ticket', url: 'https://a.example/x' }],
    };
    const base = {
      ...TRIP_BODY,
      ...{ name: 'n', description: '', start: { ...START, name: '' }, stays: [] },
      days: [{ ...TRIP_BODY.days[0], title: '', stops: [], end: { kind: 'start' } }],
      ideas: Array.from({ length: NOTES }, (_, index) => ({
        id: `i${index}`,
        name: 'i',
        note: '',
      })),
    };
    const roomLeft = (characters) => {
      const [first, ...others] = base.ideas;
      const written = 1 + NOTES + (NOTES - 1) * 1990;
      return [
        { ...first, note: note(100_000 - written - characters) },
        ...others.map((idea) => ({ ...idea, note: note(1990) })),
      ];
    };
    for (const [part, characters] of Object.entries(texts)) {
      const trip = (room) => ({ ...base, [part]: helpers[part], ideas: roomLeft(room) });
      const renamed = { description: 'd' };
      expect(describeTrip(trip(characters), renamed)).toEqual({ refused: 'tooMuchText' });
      expect(describeTrip(trip(characters + 1), renamed)).not.toHaveProperty('refused');
    }
  });

  it('do not keep a trip that is over one already from being put right', () => {
    const over = { ...full, ideas: [...full.ideas, IDEA, { ...IDEA, id: d1 }] };
    const { document, skipped } = applyOperations(over, [
      { kind: 'removeIdea', ideaId: d1 },
      { kind: 'rename', name: '' },
    ]);

    expect(document.ideas).toHaveLength(61);
    expect(document.name).toBe(full.name);
    expect(skipped).toHaveLength(1);
  });
});
