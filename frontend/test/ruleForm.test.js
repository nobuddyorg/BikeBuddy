import { describe, expect, it } from 'vitest';
import { MAX_COLLECTION_ITEMS } from '../src/lib/collectionItems.js';
import { newCollection } from '../src/lib/collections.js';
import {
  fieldsOfRule,
  fittingBy,
  problemOfRule,
  ruleOfFields,
  yearsToChoose,
} from '../src/lib/ruleForm.js';

const ALPS = { south: 46, west: 7, north: 48, east: 12 };
const VIEW = { south: 1, west: 2, north: 3, east: 4 };
const EMPTY = { year: '', months: '', region: '', minKm: '', maxKm: '', name: '' };
const on = (id, day) => ({ id, name: id, createdAt: `${day}T09:00:00`, distance: 100 });

describe('the fields of a rule', () => {
  const RULE = { year: 2026, months: [6, 7], region: ALPS, minKm: 50.5, maxKm: 100, name: 'Pass' };
  const FIELDS = {
    ...{ year: '2026', months: '6,7', region: 'before' },
    ...{ minKm: '50.5', maxKm: '100', name: 'Pass' },
  };

  it('say what it says, and give the same rule again', () => {
    expect(fieldsOfRule(RULE)).toEqual(FIELDS);
    expect(ruleOfFields(FIELDS, { map: VIEW, before: ALPS })).toEqual(RULE);
  });

  it('are empty without one, and an empty one says nothing', () => {
    expect(fieldsOfRule()).toEqual(EMPTY);
    expect(ruleOfFields({ ...EMPTY, name: '  ', minKm: '0' }, { map: VIEW })).toEqual({});
  });

  it('may name what the map shows', () => {
    const fields = { ...EMPTY, region: 'map', name: ' Pass ' };
    expect(ruleOfFields(fields, { map: VIEW, before: ALPS })).toEqual({
      region: VIEW,
      name: 'Pass',
    });
  });
});

describe('a rule that cannot be saved', () => {
  it('says nothing, or has its lengths the wrong way round', () => {
    expect(problemOfRule({})).toBe('rule.nothingChosen');
    expect(problemOfRule({ minKm: 101, maxKm: 100 })).toBe('rule.lengthsSwapped');
  });

  it.each([{ minKm: 100, maxKm: 100 }, { minKm: 1 }, { maxKm: 1 }])('is not %j', (rule) => {
    expect(problemOfRule(rule)).toBe('');
  });
});

describe('the years to choose from', () => {
  const tours = [on('a', '2024-05-01'), on('b', '2026-05-01')];

  it('are those with rides, the present one and that of the rule', () => {
    expect(yearsToChoose({ tours, today: '2027-01-02' })).toEqual([2027, 2026, 2024]);
    const rule = { year: 2025 };
    expect(yearsToChoose({ tours, rule, today: '2026-01-02' })).toEqual([2026, 2025, 2024]);
  });
});

describe('what fits a rule', () => {
  const tours = [on('may', '2026-05-01'), on('june', '2026-06-01'), on('july', '2026-07-01')];

  it('is counted beside the room for it', () => {
    const collection = {
      ...newCollection({ id: 'c1', name: 'c', tourIds: ['by hand', 'may', 'june'] }),
      ...{ planIds: ['plan', 'other plan'], rule: { months: [5, 6] } },
    };
    expect(fittingBy({ collection, rule: { months: [6, 7] }, tours })).toEqual({
      fitting: 2,
      room: MAX_COLLECTION_ITEMS - 3,
    });
  });
});
