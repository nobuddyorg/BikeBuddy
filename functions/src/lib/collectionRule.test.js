'use strict';

const { randomUUID } = require('node:crypto');
const { MAX_LEFT_OUT, ruleSchema, ruleAfter } = require('./collectionRule');

const REGION = { south: 46, west: 9, north: 47.5, east: 12.5 };
const RULE = {
  year: 2026,
  months: [6, 7, 12],
  region: REGION,
  minKm: 80.5,
  maxKm: 300,
  name: 'Pass',
  leftOut: ['22222222-2222-4222-8222-222222222222'],
};
const accepts = (rule) => ruleSchema.safeParse(rule).success;

describe('ruleSchema', () => {
  it('keeps a complete rule as it is, and trims the name', () => {
    expect(ruleSchema.parse(RULE)).toStrictEqual(RULE);
    expect(ruleSchema.parse({ name: ' Pass ' })).toStrictEqual({ name: 'Pass' });
  });

  it.each(['year', 'months', 'region', 'minKm', 'maxKm', 'name'])(
    'accepts a rule of its %s alone, with a ride left out',
    (condition) => {
      expect(accepts({ [condition]: RULE[condition], leftOut: RULE.leftOut })).toBe(true);
    },
  );

  it('accepts an empty one, which ends a rule', () => {
    expect(accepts({})).toBe(true);
  });

  it.each([
    ['nothing but what is left out', { leftOut: RULE.leftOut }],
    ['a field it does not know', { year: 2026, country: 'IT' }],
    ['a year as text', { year: '2026' }],
    ['half a year', { year: 2026.5 }],
    ['no month', { months: [] }],
    ['a month twice', { months: [6, 6] }],
    ['month 0', { months: [0] }],
    ['month 13', { months: [13] }],
    ['half a month', { months: [6.5] }],
    ['a length of 0', { minKm: 0 }],
    ['a greatest length of 0', { maxKm: 0 }],
    ['a least length above the greatest', { minKm: 200, maxKm: 199 }],
    ['an endless length', { maxKm: Infinity }],
    ['an empty name', { name: ' ' }],
    ['a region without a side', { region: { ...REGION, east: undefined } }],
    ['a region with a field it does not know', { region: { ...REGION, zoom: 7 } }],
    ['a region upside down', { region: { ...REGION, south: 48 } }],
    ['a region the wrong way round', { region: { ...REGION, west: 13 } }],
    ['a ride left out that is no UUID', { year: 2026, leftOut: ['t1'] }],
    ['a ride left out twice', { year: 2026, leftOut: [...RULE.leftOut, ...RULE.leftOut] }],
  ])('refuses %s', (_title, rule) => {
    expect(accepts(rule)).toBe(false);
  });

  it.each([
    ['year', { year: 1970 }, { year: 1969 }],
    ['year', { year: 2100 }, { year: 2101 }],
    ['length', { minKm: 100_000 }, { minKm: 100_001 }],
    ['latitude', { region: { ...REGION, south: -90 } }, { region: { ...REGION, south: -90.1 } }],
    ['latitude', { region: { ...REGION, north: 90 } }, { region: { ...REGION, north: 90.1 } }],
    ['longitude', { region: { ...REGION, west: -180 } }, { region: { ...REGION, west: -180.1 } }],
    ['longitude', { region: { ...REGION, east: 180 } }, { region: { ...REGION, east: 180.1 } }],
    ['name', { name: 'x'.repeat(200) }, { name: 'x'.repeat(201) }],
  ])('accepts a %s up to the limit and none past it', (_title, last, tooFar) => {
    expect([accepts(last), accepts(tooFar)]).toEqual([true, false]);
  });

  it('accepts equal lengths, a point as region, and 200 rides left out, not one more', () => {
    const leftOut = Array.from({ length: MAX_LEFT_OUT + 1 }, () => randomUUID());

    expect(MAX_LEFT_OUT).toBe(200);
    expect(accepts({ minKm: 100, maxKm: 100 })).toBe(true);
    expect(accepts({ region: { south: 46, north: 46, west: 9, east: 9 } })).toBe(true);
    expect(accepts({ year: 2026, leftOut: leftOut.slice(1) })).toBe(true);
    expect(accepts({ year: 2026, leftOut })).toBe(false);
  });
});

describe('ruleAfter', () => {
  it('is what the save says, and an empty one is none', () => {
    expect(ruleAfter({}, { rule: { year: 2026 } })).toEqual({ rule: { year: 2026 } });
    expect(ruleAfter({ rule: RULE }, { rule: { year: 2026 } })).toEqual({ rule: { year: 2026 } });
    expect(ruleAfter({ rule: RULE }, { rule: {} })).toEqual({});
  });

  it('stays as it is stored where the save names none', () => {
    expect(ruleAfter({ rule: RULE }, {})).toEqual({ rule: RULE });
    expect(ruleAfter({}, {})).toEqual({});
  });
});
