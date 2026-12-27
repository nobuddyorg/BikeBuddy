'use strict';

const { randomUUID } = require('node:crypto');
const { collectionSchema } = require('./collection');
const {
  HELPER_FIELDS,
  MAX_COST_LINES,
  MAX_LIST_ITEMS,
  MAX_LITRES_PER_100_KM,
  MAX_PAPERS,
  MAX_PEOPLE,
} = require('./tripHelperSchema');
const { DAY_IDS, TRIP_BODY, TRIP_HELPERS } = require('../../test/fixtures/trips');

const { list, costs, papers } = TRIP_HELPERS;
const [ITEM] = list;
const [LINE] = costs.lines;
const [PAPER] = papers;
const EUR = (amount) => ({ amount, currency: 'EUR' });
const text = (length) => 'x'.repeat(length);
const many = (count, item) => Array.from({ length: count }, () => ({ ...item, id: randomUUID() }));

const withItem = (change) => ({ list: [{ ...ITEM, ...change }] });
const withCosts = (change) => ({ costs: { ...costs, ...change } });
const withLine = (change) => withCosts({ lines: [{ ...LINE, ...change }] });
const withPaper = (change) => ({ papers: [{ ...PAPER, ...change }] });
const accepts = (change) => collectionSchema.safeParse({ ...TRIP_BODY, ...change }).success;

describe('what helps to plan a trip', () => {
  it('is kept as it is, and may be there or not', () => {
    const trip = { ...TRIP_BODY, ...TRIP_HELPERS };

    expect(collectionSchema.parse(trip)).toStrictEqual(trip);
    expect(HELPER_FIELDS).toEqual(['list', 'costs', 'papers']);
    expect(accepts({ list: [], costs: { lines: [] }, papers: [] })).toBe(true);
  });

  it('is trimmed', () => {
    const read = collectionSchema.parse({
      ...TRIP_BODY,
      ...withItem({ text: ' Rope ', group: ' Tools ' }),
      ...withLine({ name: ' Toll ' }),
      ...withPaper({ name: ' Ticket ', url: ' https://a.example/t ' }),
    });

    expect(read).toMatchObject({
      list: [{ text: 'Rope', group: 'Tools' }],
      costs: { lines: [{ name: 'Toll' }] },
      papers: [{ name: 'Ticket', url: 'https://a.example/t' }],
    });
  });

  it.each([
    ['lines of the list', MAX_LIST_ITEMS, (count) => ({ list: many(count, ITEM) })],
    ['lines of the costs', MAX_COST_LINES, (count) => withCosts({ lines: many(count, LINE) })],
    ['papers', MAX_PAPERS, (count) => ({ papers: many(count, PAPER) })],
    ['people', MAX_PEOPLE, (people) => withCosts({ people })],
    ['litres', MAX_LITRES_PER_100_KM, (litresPer100Km) => withCosts({ litresPer100Km })],
    ['the price of a litre', 1_000_000, (amount) => withCosts({ pricePerLitre: EUR(amount) })],
    ['a planned amount', 1_000_000, (amount) => withLine({ planned: EUR(amount) })],
    ['a paid amount', 1_000_000, (amount) => withLine({ paid: EUR(amount) })],
    ['a line of the list', 200, (length) => withItem({ text: text(length) })],
    ['the name of a group', 200, (length) => withItem({ group: text(length) })],
    ['the name of a cost', 200, (length) => withLine({ name: text(length) })],
    ['the name of a paper', 200, (length) => withPaper({ name: text(length) })],
    ['a link', 500, (length) => withPaper({ url: 'https://a.example/'.padEnd(length, 'x') })],
  ])('accepts %s up to %i and none past it', (_title, limit, changeWith) => {
    expect([accepts(changeWith(limit)), accepts(changeWith(limit + 1))]).toEqual([true, false]);
  });

  it('has the limits the app goes by', () => {
    expect([MAX_LIST_ITEMS, MAX_COST_LINES, MAX_PAPERS]).toEqual([100, 100, 30]);
    expect([MAX_PEOPLE, MAX_LITRES_PER_100_KM]).toEqual([20, 50]);
  });

  it.each([
    ['a field it does not know in the list', withItem({ note: 'x' })],
    ['a field it does not know in a cost', withLine({ paidBy: 'Ada' })],
    ['a field it does not know in the costs', withCosts({ currency: 'EUR' })],
    ['a field it does not know in a paper', withPaper({ file: 'x' })],
    ['an empty line', withItem({ text: ' ' })],
    ['a tick that is none', withItem({ done: false })],
    ['a line that is not about fuel', withLine({ isFuel: false })],
    ['costs without lines', { costs: {} }],
    ['nobody', withCosts({ people: 0 })],
    ['half a person', withCosts({ people: 1.5 })],
    ['less than no fuel', withCosts({ litresPer100Km: -1 })],
    ['an amount below 0', withLine({ paid: EUR(-1) })],
    ['a stay that is no id', withLine({ stayId: 'x' })],
    ['a nameless paper', withPaper({ name: '' })],
    ['a link that is not https', withPaper({ url: 'http://a.example' })],
    ['a link with a password', withPaper({ url: 'https://ada:word@a.example' })],
    ['a line of the list without a proper id', withItem({ id: 'x' })],
    ['a cost without a proper id', withLine({ id: 'x' })],
    ['a paper without a proper id', withPaper({ id: 'x' })],
    ['one id for a day and a line of the list', withItem({ id: DAY_IDS.d1 })],
    ['one id for a day and a cost', withLine({ id: DAY_IDS.d1 })],
    ['one id for a day and a paper', withPaper({ id: DAY_IDS.d1 })],
  ])('refuses %s', (_title, change) => {
    expect(accepts(change)).toBe(false);
  });

  it('counts toward the text of a trip', () => {
    const notes = (rest) =>
      Array.from({ length: 50 }, (_, index) => ({
        ...{ id: randomUUID(), name: 'x' },
        note: text(Math.floor((rest + index) / 50) - 1),
      }));
    const written = {
      list: [{ ...ITEM, text: text(10), group: text(20) }],
      costs: { lines: [{ ...LINE, name: text(30) }] },
      papers: [{ ...PAPER, name: text(40), url: 'https://a.example/'.padEnd(50, 'x') }],
    };
    const bare = { ...TRIP_BODY, name: 'x', description: '', stays: [] };
    const days = [{ ...bare.days[0], stops: [], end: { kind: 'open' } }];
    const start = { ...bare.start, name: '' };
    const acceptsAll = (length) =>
      accepts({ ...bare, days, start, ...written, ideas: notes(length) });

    // One character is the name of the trip.
    const room = 100_000 - 1 - 150;
    expect([acceptsAll(room), acceptsAll(room + 1)]).toEqual([true, false]);
  });
});
