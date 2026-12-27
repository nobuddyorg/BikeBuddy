import { beforeEach, describe, expect, it } from 'vitest';
import * as changes from '../src/lib/tripChanges.js';
import { HELPER_OPERATIONS } from '../src/lib/tripHelperOperations.js';
import { applyOperations } from '../src/lib/tripOperations.js';
import { applied, broken, expectSkipped, idMaker } from './trips.setup.js';
import { STAY_IDS, TRIP_BODY, TRIP_HELPERS } from './trips.js';

const EUR = (amount) => ({ amount, currency: 'EUR' });
const GONE = { refused: 'gone' };
const NOTHING = { refused: 'nothingToDo' };
const TRIP = { ...TRIP_BODY, ...TRIP_HELPERS };
const [SPRAY, PASSPORT] = TRIP_HELPERS.list;
const [FERRY, INN, FUEL] = TRIP_HELPERS.costs.lines;
const [TICKET] = TRIP_HELPERS.papers;

let newId;
beforeEach(() => {
  newId = idMaker(6);
});
/** What the operation makes of the trip with every helper in it. */
const after = (kind, values, trip = TRIP) => applied(trip, changes[kind](trip, values));

it('has every operation among the changes, and keeps to what a trip can be', () => {
  expect(Object.keys(HELPER_OPERATIONS).filter((kind) => !changes[kind])).toEqual([]);
  expect(broken(TRIP)).toEqual([]);
});

describe('the list', () => {
  it('begins with its first lines and goes on at the end, each of them once', () => {
    const items = [1, 2].map((number) => ({ id: newId(), text: `Glove ${number}`, group: '' }));

    expect(after('addListItems', { items }, TRIP_BODY).list).toEqual(items);
    expect(after('addListItems', { items: [SPRAY, ...items] }).list).toEqual([
      SPRAY,
      PASSPORT,
      ...items,
    ]);
  });

  it('changes a line, and ticks it or not', () => {
    const itemId = SPRAY.id;

    expect(after('changeListItem', { itemId, changes: { text: 'Oil' } }).list[0]).toEqual({
      ...SPRAY,
      text: 'Oil',
    });
    expect(after('tickListItem', { itemId }).list).toEqual([{ ...SPRAY, done: true }, PASSPORT]);
    const { done, ...unticked } = PASSPORT;
    expect(done).toBe(true);
    expect(after('untickListItem', { itemId: PASSPORT.id }).list).toStrictEqual([SPRAY, unticked]);
    expect(changes.tickListItem(TRIP, { itemId: PASSPORT.id })).toEqual(NOTHING);
  });

  it('renames a group with all its lines', () => {
    expect(after('renameListGroup', { group: 'Tools', name: 'Bike' }).list).toEqual([
      { ...SPRAY, group: 'Bike' },
      PASSPORT,
    ]);
    expect(changes.renameListGroup(TRIP_BODY, { group: 'Tools', name: '' })).toHaveProperty('kind');
  });

  it('stays as an empty one, so that a page from before it says nothing against it', () => {
    const itemIds = [SPRAY.id, PASSPORT.id];

    expect(after('removeListItems', { itemIds }).list).toEqual([]);
    expect(after('removeListItems', { itemIds: [SPRAY.id] }).list).toEqual([PASSPORT]);
  });

  it('holds 100 lines, and none without a text', () => {
    const items = Array.from({ length: 99 }, () => ({ id: newId(), text: 'Sock', group: '' }));

    expect(changes.addListItems(TRIP, { items })).toEqual({ refused: 'tooManyListItems' });
    expect(after('addListItems', { items: items.slice(1) }).list).toHaveLength(100);
    expect(changes.changeListItem(TRIP, { itemId: SPRAY.id, changes: { text: ' ' } })).toEqual({
      refused: 'noText',
    });
  });
});

describe('the costs', () => {
  it('know how many ride, and what the motorcycle takes', () => {
    const change = { changes: { people: 1 }, unset: ['pricePerLitre'] };
    const { pricePerLitre, ...costs } = TRIP_HELPERS.costs;

    expect(pricePerLitre).toBeDefined();
    expect(after('setCostSettings', change).costs).toStrictEqual({ ...costs, people: 1 });
    expect(after('setCostSettings', change, TRIP_BODY).costs).toStrictEqual({
      people: 1,
      lines: [],
    });
  });

  it('take, change and drop a line of the rider', () => {
    const cost = { id: newId(), name: 'Toll', planned: EUR(12) };
    const paid = { costId: FERRY.id, changes: { paid: EUR(50) }, unset: ['planned'] };

    expect(after('addCost', { cost }).costs.lines).toEqual([FERRY, INN, FUEL, cost]);
    expect(after('addCost', { cost }, TRIP_BODY).costs).toEqual({ lines: [cost] });
    expect(after('changeCost', paid).costs.lines[0]).toStrictEqual({
      ...{ id: FERRY.id, name: 'Ferry', paid: EUR(50) },
    });
    expect(after('removeCost', { costId: FERRY.id }).costs).toEqual({
      ...TRIP_HELPERS.costs,
      lines: [INN, FUEL],
    });
  });

  it('say once what was paid for a hotel or the fuel, whoever says so', () => {
    const other = { id: newId(), name: 'At the Gate', stayId: STAY_IDS.W, paid: EUR(101) };
    const fuel = { id: newId(), name: '', isFuel: true, paid: EUR(40) };
    const elsewhere = { ...other, id: newId(), stayId: STAY_IDS.C };

    expect(after('setPaid', { line: other }).costs.lines).toEqual([
      FERRY,
      { ...other, id: INN.id },
      FUEL,
    ]);
    expect(after('setPaid', { line: fuel }).costs.lines).toEqual([
      ...[FERRY, INN],
      { ...fuel, id: FUEL.id },
    ]);
    expect(after('setPaid', { line: elsewhere }).costs.lines).toEqual([
      ...[FERRY, INN, FUEL],
      elsewhere,
    ]);
  });

  it('forget what was paid', () => {
    const { paid, ...line } = INN;

    expect(paid).toBeDefined();
    expect(after('setPaid', { line }).costs.lines).toEqual([FERRY, FUEL]);
    expect(changes.setPaid(TRIP, { line: { ...line, stayId: STAY_IDS.C } })).toEqual(NOTHING);
  });

  it('hold 100 lines', () => {
    const lines = Array.from({ length: 100 }, () => ({ id: newId(), name: 'Toll' }));
    const full = { ...TRIP_BODY, costs: { lines } };

    expect(changes.addCost(full, { cost: { id: newId(), name: '' } })).toEqual({
      refused: 'tooManyCosts',
    });
  });
});

describe('the papers', () => {
  it('take, change and drop a link', () => {
    const paper = { id: newId(), name: 'Insurance', url: 'https://insurance.example/card' };
    const rename = { paperId: TICKET.id, changes: { name: 'Ferry back' } };

    expect(after('addPaper', { paper }).papers).toEqual([TICKET, paper]);
    expect(after('addPaper', { paper }, TRIP_BODY).papers).toEqual([paper]);
    expect(after('changePaper', rename).papers).toEqual([{ ...TICKET, name: 'Ferry back' }]);
    expect(after('removePaper', { paperId: TICKET.id }).papers).toEqual([]);
  });

  it('hold 30 links, each with a name', () => {
    const papers = Array.from({ length: 30 }, () => ({ ...TICKET, id: newId() }));
    const paper = { ...TICKET, id: newId() };

    expect(changes.addPaper({ ...TRIP_BODY, papers }, { paper })).toEqual({
      refused: 'tooManyPapers',
    });
    expect(changes.addPaper(TRIP, { paper: { ...paper, name: ' ' } })).toEqual({
      refused: 'noName',
    });
  });
});

describe('what another device took out meanwhile', () => {
  const cases = [
    ['changeListItem', { itemId: SPRAY.id, changes: { text: 'Oil' } }],
    ['tickListItem', { itemId: SPRAY.id }],
    ['untickListItem', { itemId: PASSPORT.id }],
    ['changeCost', { costId: FERRY.id, changes: { name: 'Boat' } }],
    ['changePaper', { paperId: TICKET.id, changes: { name: 'Boat' } }],
  ];

  it.each(cases)('is not brought back by %s', (kind, values) => {
    const waiting = changes[kind](TRIP, values);
    const emptied = { ...TRIP_BODY, list: [], costs: { lines: [] }, papers: [] };

    expectSkipped(emptied, waiting);
    expectSkipped(TRIP_BODY, waiting);
    expect(changes[kind](TRIP_BODY, values)).toEqual(GONE);
  });

  it.each([
    ['removeListItems', { itemIds: [SPRAY.id] }],
    ['removeCost', { costId: FERRY.id }],
    ['removePaper', { paperId: TICKET.id }],
  ])('needs no more of %s', (kind, values) => {
    const waiting = changes[kind](TRIP, values);
    const emptied = { ...TRIP, list: [], costs: { lines: [] }, papers: [] };

    expect(applyOperations(emptied, [waiting])).toEqual({ document: emptied, skipped: [] });
  });
});
