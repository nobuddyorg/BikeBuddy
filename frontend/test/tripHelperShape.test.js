import { describe, expect, it } from 'vitest';
import { isCosts, isList, isPapers, money } from '../src/lib/tripHelperShape.js';
import { TRIP_HELPERS } from './trips.js';

const long = (length) => 'x'.repeat(length);
const many = (count, item) =>
  Array.from({ length: count }, (_, index) => ({ ...item, id: String(index) }));
const EUR = { amount: 5, currency: 'EUR' };
const ITEM = { id: 'a', text: 'Oil', group: '' };
const LINE = { id: 'a', name: '' };
const PAPER = { id: 'a', name: 'Ticket', url: 'https://ferry.example/1' };

const withItem = (changes) => isList([{ ...ITEM, ...changes }]);
const withLine = (changes) => isCosts({ lines: [{ ...LINE, ...changes }] });
const withCosts = (changes) => isCosts({ lines: [], ...changes });
const withPaper = (changes) => isPapers([{ ...PAPER, ...changes }]);

/** For each: the check, the field, what it takes and what it refuses. */
const FIELDS = [
  [withItem, 'id', ['a', long(36)], ['', long(37), undefined]],
  [withItem, 'text', ['x', long(200)], ['', ' ', long(201), undefined]],
  [withItem, 'group', ['', long(200)], [long(201), undefined]],
  [withItem, 'done', [true], [false]],
  [withItem, 'note', [], ['']],
  [withLine, 'id', ['a'], ['', undefined]],
  [withLine, 'name', ['', long(200)], [long(201), undefined]],
  [withLine, 'stayId', ['a'], ['']],
  [withLine, 'isFuel', [true], [false]],
  [withLine, 'planned', [EUR], [null, 5]],
  [withLine, 'paid', [EUR], [null, 5]],
  [withLine, 'note', [], ['']],
  [withCosts, 'lines', [[], many(100, LINE)], [undefined, many(101, LINE)]],
  [withCosts, 'people', [1, 20], [0, 21, 1.5]],
  [withCosts, 'litresPer100Km', [0, 5.5, 50], [-1, 50.1]],
  [withCosts, 'pricePerLitre', [EUR], [null, 1.8]],
  [withCosts, 'total', [], [1]],
  [withPaper, 'id', ['a'], ['', undefined]],
  [withPaper, 'name', ['x', long(200)], ['', ' ', long(201)]],
  [
    withPaper,
    'url',
    ['https://a.example/x?y=1'],
    ['http://a.example', 'javascript:alert(1)', '', undefined, 5, ['https://a.example/']],
  ],
  [withPaper, 'file', [], ['']],
];

it.each(FIELDS)('%o checks %s', (check, field, taken, refused) => {
  for (const value of taken) expect([value, check({ [field]: value })]).toEqual([value, true]);
  for (const value of refused) expect([value, check({ [field]: value })]).toEqual([value, false]);
});

describe('money', () => {
  it('is an amount up to a million, in a currency by its code', () => {
    for (const amount of [0, 0.5, 1_000_000]) expect(money({ ...EUR, amount })).toBe(true);
    for (const amount of [-1, 1_000_001, '5']) expect(money({ ...EUR, amount })).toBe(false);
    for (const currency of ['eur', 'EURO', 'XEUR', '', undefined])
      expect(money({ ...EUR, currency })).toBe(false);
  });
});

describe('the list, the costs and the papers', () => {
  it('are taken as a trip has them', () => {
    expect(isList(TRIP_HELPERS.list)).toBe(true);
    expect(isCosts(TRIP_HELPERS.costs)).toBe(true);
    expect(isPapers(TRIP_HELPERS.papers)).toBe(true);
  });

  it('have an end', () => {
    expect([100, 101].map((count) => isList(many(count, ITEM)))).toEqual([true, false]);
    expect([30, 31].map((count) => isPapers(many(count, PAPER)))).toEqual([true, false]);
  });
});
